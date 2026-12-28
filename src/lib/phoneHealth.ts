// Fills in steps, sleep and workouts from the phone's health data (Android,
// Health Connect). Health Connect is where the phone, a watch or a fitness app
// keeps these, so nothing has to be typed in. Reading only starts after you
// connect it in Health and say yes on Android's own permission screen. It runs
// when the app opens, when you come back to it, and every so often while it's
// open. A night of sleep you set by hand is kept as it is.
//
// On Windows, the web, or an older Android build without Health Connect built
// in, every call here quietly does nothing.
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
type ReadType = 'steps' | 'sleep' | 'workouts' | 'distance';
interface HealthPluginLite {
  isAvailable(): Promise<{ available: boolean; reason?: string }>;
  requestAuthorization(o: { read: ReadType[]; write: ReadType[] }): Promise<{ readAuthorized: string[] }>;
  checkAuthorization(o: { read: ReadType[]; write: ReadType[] }): Promise<{ readAuthorized: string[] }>;
  queryAggregated(o: { dataType: 'steps'; startDate: string; endDate: string; bucket: 'day'; aggregation: 'sum' }): Promise<{ samples: { startDate: string; value: number }[] }>;
  readSamples(o: { dataType: 'sleep'; startDate: string; endDate: string; limit: number; ascending: boolean }): Promise<{ samples: HealthSampleLite[] }>;
  queryWorkouts(o: { startDate: string; endDate: string; limit: number; ascending: boolean }): Promise<{ workouts: WorkoutLite[] }>;
  openHealthConnectSettings(): Promise<void>;
}

const Health = registerPlugin<HealthPluginLite>('Health');

const READ: ReadType[] = ['steps', 'sleep', 'workouts', 'distance'];
const EVERY_MS = 15 * 60 * 1000;
/** How far back a normal read looks. The first read after connecting looks back a month. */
const RECENT_DAYS = 7;
const FIRST_DAYS = 30;
/** Steps and workouts older than this are tidied away. */
const KEEP_DAYS = 400;

export const DEFAULT_STEP_GOAL = 8000;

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

/** Shows Android's Health Connect permission screen. True when at least steps or sleep were allowed. */
export async function askPhoneHealth(): Promise<boolean> {
  if (!phoneHealthBuiltIn()) return false;
  try {
    const r = await Health.requestAuthorization({ read: READ, write: [] });
    return r.readAuthorized.some((t) => t === 'steps' || t === 'sleep' || t === 'workouts');
  } catch {
    return false;
  }
}

/** What you allowed, without asking again. */
export async function phoneHealthAllowed(): Promise<ReadType[]> {
  if (!phoneHealthBuiltIn()) return [];
  try {
    const r = await Health.checkAuthorization({ read: READ, write: [] });
    return r.readAuthorized.filter((t): t is ReadType => (READ as string[]).includes(t));
  } catch {
    return [];
  }
}

/** Opens Health Connect, where you can change what the app may read (or install it). */
export async function openHealthConnect(): Promise<void> {
  if (!phoneHealthBuiltIn()) return;
  try { await Health.openHealthConnectSettings(); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- reading

export interface PhoneNight { date: string; bedTime: string; wakeTime: string; minutes: number }
export interface PhoneHealthRead {
  from: string; // first day read (YYYY-MM-DD)
  steps: StepDay[] | null; // null: not allowed or couldn't be read
  nights: PhoneNight[] | null;
  workouts: Workout[] | null;
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const midnight = (iso: string) => new Date(iso + 'T00:00:00');

/**
 * One night from a Health Connect sleep session: dated by the morning you woke
 * up, counting only time asleep when the phone or watch split it into stages.
 */
export function nightFromSample(s: HealthSampleLite): PhoneNight | null {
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
  if (minutes < 60) return null; // a nap or a stray record, not a night
  return { date: isoOf(end), bedTime: hhmm(start), wakeTime: hhmm(end), minutes };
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

/** Reads the last few days from Health Connect. Each part is null when it couldn't be read. */
export async function readPhoneHealth(days: number): Promise<PhoneHealthRead | null> {
  if (!phoneHealthBuiltIn()) return null;
  const today = todayISO();
  const from = addDays(today, -(days - 1));
  const startDate = midnight(from).toISOString();
  const endDate = new Date().toISOString();

  const steps = await Health.queryAggregated({ dataType: 'steps', startDate, endDate, bucket: 'day', aggregation: 'sum' })
    .then((r) => {
      const byDay = new Map<string, number>();
      for (const s of r.samples ?? []) {
        // Buckets start at local midnight; an hour in keeps clock changes on the right day.
        const day = isoOf(new Date(new Date(s.startDate).getTime() + 3600_000));
        byDay.set(day, (byDay.get(day) ?? 0) + Math.round(s.value || 0));
      }
      return [...byDay].map(([date, n]) => ({ date, steps: n }));
    })
    .catch(() => null);

  // Sleep that ended this morning started last evening, so look a day further back.
  const nights = await Health.readSamples({ dataType: 'sleep', startDate: midnight(addDays(from, -1)).toISOString(), endDate, limit: 200, ascending: true })
    .then((r) => {
      const best = new Map<string, PhoneNight>();
      for (const s of r.samples ?? []) {
        const n = nightFromSample(s);
        if (!n || n.date < from) continue;
        // Two sessions on one morning (a split night, or a nap): keep the longer one.
        const prev = best.get(n.date);
        if (!prev || n.minutes > prev.minutes) best.set(n.date, n);
      }
      return [...best.values()];
    })
    .catch(() => null);

  const workouts = await Health.queryWorkouts({ startDate, endDate, limit: 200, ascending: true })
    .then((r) => (r.workouts ?? []).map(workoutFrom).filter((w): w is Workout => !!w))
    .catch(() => null);

  return { from, steps, nights, workouts };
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
 * Puts what the phone read into the saved data. Steps and workouts come only
 * from the phone, so they follow it (a workout deleted there goes here too).
 * Sleep fills empty nights and nights it filled before; a night you set by hand
 * stays yours. Outdoor walks, runs and rides become time outside once, unless
 * that's switched off. True when something changed.
 */
export function mergePhoneHealth(d: AppData, read: PhoneHealthRead): boolean {
  let changed = false;
  const keepFrom = addDays(todayISO(), -KEEP_DAYS);

  if (read.steps) {
    const fresh = new Map(read.steps.filter((s) => s.steps > 0).map((s) => [s.date, s.steps]));
    const next: StepDay[] = d.stepDays.filter((s) => s.date >= keepFrom && (s.date < read.from || fresh.has(s.date)));
    for (const [date, steps] of fresh) {
      const i = next.findIndex((s) => s.date === date);
      if (i === -1) next.push({ date, steps });
      else if (next[i].steps !== steps) next[i] = { date, steps };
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
 * Reads the phone now and saves anything new. Returns false when it couldn't
 * be read at all (not connected, not allowed, or not on this phone).
 */
export async function syncPhoneHealth(
  current: () => AppData,
  update: (fn: (d: AppData) => void) => void,
): Promise<boolean> {
  const ph = current().settings.phoneHealth;
  if (!ph?.on || !phoneHealthBuiltIn()) return false;
  const read = await readPhoneHealth(ph.lastSync ? RECENT_DAYS : FIRST_DAYS);
  if (!read || (!read.steps && !read.nights && !read.workouts)) return false;
  const now = Date.now();
  update((d) => {
    if (!d.settings.phoneHealth?.on) return;
    mergePhoneHealth(d, read);
    d.settings.phoneHealth.lastSync = now;
  });
  return true;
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
      // Coming back to the app often shouldn't read every time: once a minute is plenty.
      if (!force && Date.now() - lastRun < 60_000) return;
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
