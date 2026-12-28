// Fills in steps, walking distance, sleep and workouts from the phone's health data
// (Android, Health Connect). Health Connect is where the phone, a watch or a fitness
// app keeps these, so nothing has to be typed in. Reading only starts after you
// connect it in Health and say yes on Android's own permission screen. It runs when
// the app opens, when you come back to it, and every so often while it's open.
// A night of sleep you set by hand is kept as it is.
//
// On Windows, the web, or an older Android build without Health Connect built in,
// every call here quietly does nothing.
import { useEffect, useRef } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AppData, OutdoorEntry, SleepLog, StepDay, Workout } from '../types';
import { addDays, isoOf, todayISO } from './date';
import { uid } from './format';

// Only the parts of the Health Connect plugin this app uses.
interface HealthSampleLite {
  value: number;
  startDate: string;
  endDate: string;
  stages?: { stage: string; durationMinutes: number }[];
}
interface WorkoutLite {
  workoutType: string;
  duration: number; // seconds
  startDate: string;
  endDate: string;
  totalDistance?: number; // meters
  platformId?: string;
}
export type ReadType = 'steps' | 'distance' | 'sleep' | 'workouts';
interface HealthPluginLite {
  isAvailable(): Promise<{ available: boolean; reason?: string }>;
  requestAuthorization(o: { read: ReadType[]; write: ReadType[] }): Promise<{ readAuthorized: string[] }>;
  checkAuthorization(o: { read: ReadType[]; write: ReadType[] }): Promise<{ readAuthorized: string[] }>;
  queryAggregated(o: { dataType: 'steps' | 'distance'; startDate: string; endDate: string; bucket: 'day'; aggregation: 'sum' }): Promise<{ samples: { startDate: string; value: number }[] }>;
  readSamples(o: { dataType: 'steps' | 'sleep' | 'distance'; startDate: string; endDate: string; limit: number; ascending: boolean }): Promise<{ samples: HealthSampleLite[] }>;
  queryWorkouts(o: { startDate: string; endDate: string; limit: number; ascending: boolean }): Promise<{ workouts: WorkoutLite[] }>;
  openHealthConnectSettings(): Promise<void>;
}

const Health = registerPlugin<HealthPluginLite>('Health');

export const READ_TYPES: ReadType[] = ['steps', 'distance', 'sleep', 'workouts'];
const EVERY_MS = 15 * 60 * 1000;
/** How far back a normal read looks. First read stays safely inside Health Connect's 30-day default window. */
const RECENT_DAYS = 7;
const FIRST_DAYS = 29;
const MAX_WINDOW_MS = 29 * 86400_000;
/** Steps and workouts older than this are tidied away. */
const KEEP_DAYS = 400;

export const DEFAULT_STEP_GOAL = 8000;

let openedSettingsAt = 0;

/** Marks that the user jumped to Android Health Connect settings so we sync right away on return. */
export function markHealthSettingsOpened(): void {
  openedSettingsAt = Date.now();
}

/** True only in an Android build that has Health Connect reading built in. */
export function phoneHealthBuiltIn(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('Health');
}

export type PhoneHealthState = 'notHere' | 'needsApp' | 'ready';

/** Can this phone give health data? 'needsApp' means Health Connect isn't installed or needs an update. */
export async function phoneHealthState(): Promise<PhoneHealthState> {
  if (!phoneHealthBuiltIn()) return 'notHere';
  try {
    const r = await Health.isAvailable();
    return r.available ? 'ready' : 'needsApp';
  } catch {
    return 'needsApp';
  }
}

/** Shows Android's Health Connect permission screen. True when at least one requested type was allowed. */
export async function askPhoneHealth(): Promise<boolean> {
  if (!phoneHealthBuiltIn()) return false;
  try {
    const r = await Health.requestAuthorization({ read: READ_TYPES, write: [] });
    return r.readAuthorized.some((t) => (READ_TYPES as string[]).includes(t));
  } catch {
    return false;
  }
}

/** What you allowed, without asking again. */
export async function phoneHealthAllowed(): Promise<ReadType[]> {
  if (!phoneHealthBuiltIn()) return [];
  try {
    const r = await Health.checkAuthorization({ read: READ_TYPES, write: [] });
    return r.readAuthorized.filter((t): t is ReadType => (READ_TYPES as string[]).includes(t));
  } catch {
    return [];
  }
}

/** Opens Health Connect, where you can change what the app may read (or install it). */
export async function openHealthConnect(): Promise<void> {
  if (!phoneHealthBuiltIn()) return;
  markHealthSettingsOpened();
  try { await Health.openHealthConnectSettings(); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- reading

export interface PhoneNight { date: string; bedTime: string; wakeTime: string; minutes: number }
export interface PhoneHealthRead {
  from: string; // first day read (YYYY-MM-DD)
  allowed: ReadType[];
  steps: StepDay[] | null; // null: not allowed or couldn't be read
  nights: PhoneNight[] | null;
  workouts: Workout[] | null;
}
export interface PhoneHealthSyncResult {
  ok: boolean;
  allowed: ReadType[];
  stepsToday: number;
  kmToday: number;
  lastNightMin: number | null;
  nightsCount: number;
  workoutsCount: number;
  error?: string;
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const midnight = (iso: string) => new Date(iso + 'T00:00:00');
const clampStartIso = (target: Date): string =>
  new Date(Math.max(target.getTime(), Date.now() - MAX_WINDOW_MS)).toISOString();

interface SleepSegment {
  date: string;
  startMs: number;
  endMs: number;
  minutes: number;
}

function sleepSegmentFromSample(s: HealthSampleLite): SleepSegment | null {
  const start = new Date(s.startDate);
  const end = new Date(s.endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return null;
  let minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (s.stages && s.stages.length) {
    const asleep = s.stages
      .filter((st) => st.stage !== 'awake' && st.stage !== 'inBed')
      .reduce((n, st) => n + (st.durationMinutes || 0), 0);
    if (asleep > 0) minutes = Math.round(asleep);
  }
  if (minutes < 20) return null; // ignore tiny stray fragments
  return { date: isoOf(end), startMs: start.getTime(), endMs: end.getTime(), minutes };
}

/**
 * One night from a Health Connect sleep session: dated by the morning you woke
 * up, counting only time asleep when the phone or watch split it into stages.
 */
export function nightFromSample(s: HealthSampleLite): PhoneNight | null {
  const seg = sleepSegmentFromSample(s);
  if (!seg || seg.minutes < 45) return null;
  return {
    date: seg.date,
    bedTime: hhmm(new Date(seg.startMs)),
    wakeTime: hhmm(new Date(seg.endMs)),
    minutes: seg.minutes,
  };
}

/**
 * Combines split-night sleep segments for the same wake-up date while dropping
 * overlapping records (e.g. phone + watch both writing the same night).
 */
function mergeSleepSegments(samples: HealthSampleLite[], from: string): PhoneNight[] {
  const byDay = new Map<string, SleepSegment[]>();
  for (const s of samples) {
    const seg = sleepSegmentFromSample(s);
    if (!seg || seg.date < from) continue;
    const list = byDay.get(seg.date);
    if (list) list.push(seg);
    else byDay.set(seg.date, [seg]);
  }

  const out: PhoneNight[] = [];
  for (const [date, list] of byDay) {
    // Keep longer segments first and drop anything overlapping an already-kept segment.
    const sorted = list.slice().sort((a, b) => b.minutes - a.minutes);
    const kept: SleepSegment[] = [];
    for (const seg of sorted) {
      const overlaps = kept.some((k) => seg.startMs < k.endMs && seg.endMs > k.startMs);
      if (!overlaps) kept.push(seg);
    }
    if (kept.length === 0) continue;
    const minutes = kept.reduce((sum, seg) => sum + seg.minutes, 0);
    if (minutes < 45) continue; // ignore naps / stray records under 45 min total
    const earliestStart = Math.min(...kept.map((seg) => seg.startMs));
    const latestEnd = Math.max(...kept.map((seg) => seg.endMs));
    out.push({
      date,
      bedTime: hhmm(new Date(earliestStart)),
      wakeTime: hhmm(new Date(latestEnd)),
      minutes,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** One workout, as the app keeps it. */
export function workoutFrom(w: WorkoutLite): Workout | null {
  const start = new Date(w.startDate);
  if (isNaN(start.getTime())) return null;
  const minutes = Math.round((w.duration || 0) / 60);
  if (minutes < 1) return null;
  return {
    id: w.platformId || `${w.startDate}|${w.workoutType}`,
    date: isoOf(start),
    start: hhmm(start),
    minutes,
    type: w.workoutType || 'other',
    ...(w.totalDistance && w.totalDistance > 50 ? { km: Math.round(w.totalDistance / 100) / 10 } : {}),
  };
}

async function readDailyMetric(
  dataType: 'steps' | 'distance',
  startDate: string,
  endDate: string,
  allowed: boolean,
): Promise<Map<string, number> | null> {
  if (!allowed) return null;
  const agg = await Health.queryAggregated({ dataType, startDate, endDate, bucket: 'day', aggregation: 'sum' })
    .then((r) => {
      const byDay = new Map<string, number>();
      for (const s of r.samples ?? []) {
        // Buckets start at local midnight; an hour in keeps clock changes on the right day.
        const day = isoOf(new Date(new Date(s.startDate).getTime() + 3600_000));
        byDay.set(day, (byDay.get(day) ?? 0) + (s.value || 0));
      }
      return byDay;
    })
    .catch(() => null);

  if (agg && agg.size > 0) return agg;

  // Fallback: sum raw samples per local day if daily aggregation failed or returned empty.
  const raw = await Health.readSamples({ dataType, startDate, endDate, limit: 1000, ascending: false })
    .then((r) => {
      const byDay = new Map<string, number>();
      for (const s of r.samples ?? []) {
        const d = new Date(s.startDate);
        if (isNaN(d.getTime())) continue;
        const day = isoOf(d);
        byDay.set(day, (byDay.get(day) ?? 0) + (s.value || 0));
      }
      return byDay;
    })
    .catch(() => null);

  return raw ?? agg;
}

/** Reads the last few days from Health Connect. Each part is null when it couldn't be read. */
export async function readPhoneHealth(days: number): Promise<PhoneHealthRead | null> {
  if (!phoneHealthBuiltIn()) return null;
  const allowed = await phoneHealthAllowed();
  const has = (t: ReadType) => allowed.includes(t);

  const clampedDays = Math.min(days, FIRST_DAYS);
  const today = todayISO();
  const from = addDays(today, -(clampedDays - 1));
  const startDate = clampStartIso(midnight(from));
  const endDate = new Date().toISOString();

  const [stepMap, distanceMap] = await Promise.all([
    readDailyMetric('steps', startDate, endDate, has('steps')),
    readDailyMetric('distance', startDate, endDate, has('distance')),
  ]);

  let steps: StepDay[] | null = null;
  if (stepMap !== null || distanceMap !== null) {
    const dates = new Set<string>([
      ...(stepMap ? stepMap.keys() : []),
      ...(distanceMap ? distanceMap.keys() : []),
    ]);
    steps = [...dates].sort().map((date) => {
      const n = Math.round(stepMap?.get(date) ?? 0);
      const meters = distanceMap?.get(date) ?? 0;
      const km = meters > 50 ? Math.round(meters / 100) / 10 : undefined;
      return km !== undefined ? { date, steps: n, km } : { date, steps: n };
    });
  }

  // Sleep that ended this morning started last evening, so look a day further back (clamped inside 30d).
  const nights = has('sleep')
    ? await Health.readSamples({
        dataType: 'sleep',
        startDate: clampStartIso(midnight(addDays(from, -1))),
        endDate,
        limit: 500,
        ascending: false,
      })
        .then((r) => mergeSleepSegments(r.samples ?? [], from))
        .catch(() => null)
    : null;

  let workouts: Workout[] | null = null;
  if (has('workouts')) {
    const rawWorkouts = await Health.queryWorkouts({ startDate, endDate, limit: 500, ascending: false })
      .then((r) => (r.workouts ?? []).map((w) => ({ raw: w, parsed: workoutFrom(w) })).filter((x): x is { raw: WorkoutLite; parsed: Workout } => !!x.parsed))
      .catch(() => null);

    if (rawWorkouts) {
      // Because AndroidManifest strips READ_ACTIVE_CALORIES_BURNED, the plugin's combined
      // distance+calories aggregation inside queryWorkouts can fail and drop totalDistance.
      // Recover missing distance directly for up to the 10 most recent workouts when allowed.
      if (has('distance')) {
        const missing = rawWorkouts.filter((x) => !x.parsed.km).slice(0, 10);
        await Promise.all(missing.map(async (item) => {
          try {
            const dRes = await Health.queryAggregated({
              dataType: 'distance',
              startDate: item.raw.startDate,
              endDate: item.raw.endDate,
              bucket: 'day',
              aggregation: 'sum',
            });
            const meters = (dRes.samples ?? []).reduce((sum, s) => sum + (s.value || 0), 0);
            if (meters > 50) item.parsed.km = Math.round(meters / 100) / 10;
          } catch {
            // ignore individual workout distance failures
          }
        }));
      }
      workouts = rawWorkouts.map((x) => x.parsed);
    }
  }

  return { from, allowed, steps, nights, workouts };
}

// ---------------------------------------------------------------- merging

/** Workout types that happen outdoors, and how they count as time outside. */
const OUTDOOR_KIND: Record<string, OutdoorEntry['kind']> = {
  walking: 'walk', hiking: 'nature', running: 'sport', cycling: 'sport',
  trackAndField: 'sport', soccer: 'sport', americanFootball: 'sport', australianFootball: 'sport',
  rugby: 'sport', baseball: 'sport', softball: 'sport', cricket: 'sport', golf: 'sport',
  frisbeedisc: 'sport', discSports: 'sport', skiing: 'nature', downhillSkiing: 'nature',
  crossCountrySkiing: 'nature', snowboarding: 'nature', snowshoeing: 'nature', snowSports: 'nature',
  sailing: 'nature', paddling: 'nature', paddleSports: 'nature', rowing: 'nature', surfing: 'nature',
  swimmingOpenWater: 'nature', skating: 'sport', iceSkating: 'sport', rockClimbing: 'nature',
  climbing: 'nature', equestrianSports: 'nature', fishing: 'nature', paraGliding: 'nature',
};

/** A friendly name for a workout type ("strengthTraining" → "Strength training"). */
export function workoutName(type: string): string {
  const named: Record<string, string> = {
    highIntensityIntervalTraining: 'HIIT', frisbeedisc: 'Frisbee', bikingStationary: 'Exercise bike',
    runningTreadmill: 'Treadmill run', other: 'Workout', walking: 'Walk', running: 'Run',
    cycling: 'Bike ride', hiking: 'Hike', swimmingPool: 'Swim', swimmingOpenWater: 'Open water swim',
  };
  if (named[type]) return named[type];
  const words = type.replace(/([A-Z])/g, ' $1').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const isOutdoorWorkout = (type: string): boolean => type in OUTDOOR_KIND;

/**
 * Puts what the phone read into the saved data. Steps, walking distance and workouts
 * come only from the phone, so they follow it (a workout deleted there goes here too).
 * Sleep fills empty nights and nights it filled before; a night you set by hand stays
 * yours. Outdoor walks, runs and rides become time outside once, unless switched off.
 * True when something changed.
 */
export function mergePhoneHealth(d: AppData, read: PhoneHealthRead): boolean {
  let changed = false;
  const keepFrom = addDays(todayISO(), -KEEP_DAYS);

  if (read.steps) {
    const fresh = new Map(read.steps.filter((s) => s.steps > 0 || (s.km ?? 0) > 0).map((s) => [s.date, s]));
    const next: StepDay[] = d.stepDays.filter((s) => s.date >= keepFrom && (s.date < read.from || fresh.has(s.date)));
    for (const [date, entry] of fresh) {
      const i = next.findIndex((s) => s.date === date);
      if (i === -1) {
        next.push(entry);
      } else {
        const merged: StepDay = {
          date,
          steps: entry.steps > 0 ? entry.steps : next[i].steps,
          ...((entry.km ?? next[i].km) ? { km: entry.km ?? next[i].km } : {}),
        };
        if (next[i].steps !== merged.steps || next[i].km !== merged.km) next[i] = merged;
      }
    }
    next.sort((a, b) => a.date.localeCompare(b.date));
    if (JSON.stringify(next) !== JSON.stringify(d.stepDays)) { d.stepDays = next; changed = true; }
  }

  if (read.nights) {
    for (const n of read.nights) {
      const i = d.sleepLogs.findIndex((s) => s.date === n.date);
      const log: SleepLog = { ...n, auto: true };
      if (i === -1) { d.sleepLogs.push(log); changed = true; }
      else if (d.sleepLogs[i].auto && JSON.stringify(d.sleepLogs[i]) !== JSON.stringify(log)) { d.sleepLogs[i] = log; changed = true; }
    }
  }

  if (read.workouts) {
    const fresh = new Map(read.workouts.map((w) => [w.id, w]));
    const next: Workout[] = d.workouts.filter((w) => w.date >= keepFrom && (w.date < read.from || fresh.has(w.id)));
    for (const w of fresh.values()) {
      const i = next.findIndex((x) => x.id === w.id);
      if (i === -1) next.push(w);
      else next[i] = w;
    }
    next.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    if (JSON.stringify(next) !== JSON.stringify(d.workouts)) { d.workouts = next; changed = true; }

    const ph = d.settings.phoneHealth;
    if (ph && ph.outdoor !== false) {
      const added = new Set(ph.added ?? []);
      for (const w of read.workouts) {
        const kind = OUTDOOR_KIND[w.type];
        if (!kind || w.minutes < 5 || added.has(w.id)) continue;
        d.outdoor.push({ id: uid(), date: w.date, minutes: w.minutes, kind, note: `${workoutName(w.type)} (from your phone)`, workoutId: w.id });
        added.add(w.id);
        changed = true;
      }
      // Only remember workouts that are still kept, so the list stays small.
      const kept = new Set(next.map((w) => w.id));
      const nextAdded = [...added].filter((id) => kept.has(id));
      if (JSON.stringify(nextAdded) !== JSON.stringify(ph.added ?? [])) { ph.added = nextAdded; changed = true; }
    }
  }

  return changed;
}

/**
 * Reads the phone now and saves anything new. Returns a summary of permissions
 * and what came in so the UI can report honest status instead of failing silently.
 */
export async function syncPhoneHealth(
  current: () => AppData,
  update: (fn: (d: AppData) => void) => void,
): Promise<PhoneHealthSyncResult> {
  if (!phoneHealthBuiltIn()) {
    return { ok: false, allowed: [], stepsToday: 0, kmToday: 0, lastNightMin: null, nightsCount: 0, workoutsCount: 0, error: 'Not available on this device.' };
  }
  const ph = current().settings.phoneHealth;
  if (!ph?.on) {
    const allowed = await phoneHealthAllowed();
    return { ok: false, allowed, stepsToday: 0, kmToday: 0, lastNightMin: null, nightsCount: 0, workoutsCount: 0 };
  }
  const read = await readPhoneHealth(ph.lastSync ? RECENT_DAYS : FIRST_DAYS);
  if (!read) {
    return { ok: false, allowed: [], stepsToday: 0, kmToday: 0, lastNightMin: null, nightsCount: 0, workoutsCount: 0, error: 'Could not read Health Connect.' };
  }
  if (read.allowed.length === 0) {
    return { ok: false, allowed: [], stepsToday: 0, kmToday: 0, lastNightMin: null, nightsCount: 0, workoutsCount: 0, error: 'No Health Connect permissions are turned on yet.' };
  }
  const now = Date.now();
  update((d) => {
    if (!d.settings.phoneHealth?.on) return;
    mergePhoneHealth(d, read);
    d.settings.phoneHealth.lastSync = now;
  });
  const t = todayISO();
  const todayStep = read.steps?.find((s) => s.date === t);
  const lastNight = read.nights?.length ? read.nights[read.nights.length - 1] : null;
  return {
    ok: true,
    allowed: read.allowed,
    stepsToday: todayStep?.steps ?? 0,
    kmToday: todayStep?.km ?? 0,
    lastNightMin: lastNight?.minutes ?? null,
    nightsCount: read.nights?.length ?? 0,
    workoutsCount: read.workouts?.length ?? 0,
  };
}

/** Keeps the phone's health data filled in while the app is open. */
export function usePhoneHealthAuto(data: AppData, update: (fn: (d: AppData) => void) => void) {
  const dataRef = useRef(data);
  dataRef.current = data;
  const updateRef = useRef(update);
  updateRef.current = update;
  const on = !!data.settings.phoneHealth?.on;
  useEffect(() => {
    if (!on || !phoneHealthBuiltIn()) return;
    let busy = false;
    let lastRun = 0;
    const run = (force = false) => {
      if (busy || document.visibilityState === 'hidden') return;
      const fromSettings = openedSettingsAt > 0 && Date.now() - openedSettingsAt < 5 * 60_000;
      if (fromSettings) openedSettingsAt = 0;
      if (!force && !fromSettings && Date.now() - lastRun < 5_000) return;
      busy = true;
      lastRun = Date.now();
      void syncPhoneHealth(() => dataRef.current, (fn) => updateRef.current(fn))
        .finally(() => { busy = false; });
    };
    const onVisible = () => run();
    const onAsk = () => run(true);
    run(true);
    const timer = window.setInterval(() => run(), EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('lr:phone-health-sync', onAsk);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('lr:phone-health-sync', onAsk);
    };
  }, [on]);
}
