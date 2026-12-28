// Body nudges: a glass of water while you're at home, and a stretch after long sitting.
//
// Water: a few quiet reminders a day (late morning, early afternoon, early and
// later evening), only at times the app expects you to be home, never in a
// phone-free time, and none at all once a glass is logged that day.
// "At home" comes from the Home / Work / Commute / Outdoors switch: your work
// days and hours, a place you picked yourself, or (with location on) where the
// phone was the last time the app was open. Reminders are planned ahead, so a
// change of plans the app can't see may still bring one.
//
// Stretch (Android): the phone checks its own step counter about every 20
// minutes; StretchNudge.java does the counting and sends the nudge.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AppData, BodyNudges } from '../types';
import { addDays, parseHHMM, todayISO } from './date';
import { featureOn } from './features';
import { guessPlace, placeSettings } from './place';
import { quietNow, quietSettings, wakeFor } from '../features/quiet/quietLogic';

export const WATER_TIMES = ['11:00', '14:00', '17:30', '19:30'];
export const WATER_DAYS = 3;
/** Notification ids 1401… (four a day for three days). */
export const WATER_IDS = Array.from({ length: WATER_TIMES.length * WATER_DAYS }, (_, i) => 1401 + i);
/** With location on, what the app saw last is trusted this long ahead. */
const SEEN_HOLD_MS = 2 * 60 * 60 * 1000;

export const STRETCH_CHOICES = [45, 60, 90];

export const bodyNudges = (d: AppData): Required<BodyNudges> => ({
  water: d.settings.bodyNudges?.water !== false,
  stretch: d.settings.bodyNudges?.stretch === true,
  stretchMin: d.settings.bodyNudges?.stretchMin ?? 60,
});

export const waterLoggedOn = (d: AppData, date: string) =>
  d.water.some((w) => w.date === date && w.glasses > 0);

/** Will you probably be at home at this moment? */
export function expectHome(d: AppData, at: Date, now: Date): boolean {
  const p = placeSettings(d);
  const ahead = at.getTime() - now.getTime();
  // A place you picked yourself holds until it runs out.
  if (p.manualUntil && at.getTime() < p.manualUntil) return d.settings.contextMode === 'home';
  // Automatic switching off: today follows what's picked, later days are taken as home outside work hours.
  if (!p.enabled) return at.toDateString() === now.toDateString() ? d.settings.contextMode === 'home' : guessPlace(p, at, null).mode === 'home';
  // Location on: what the app saw recently counts for the next couple of hours.
  if (p.useLocation && (p.home || p.work) && ahead < SEEN_HOLD_MS) return d.settings.contextMode === 'home';
  return guessPlace(p, at, null).mode === 'home';
}

/** The water reminders to plan from now: when, and which notification id. */
export function waterReminders(d: AppData, now: Date = new Date()): { id: number; at: Date }[] {
  if (!bodyNudges(d).water || !featureOn(d, 'health.water')) return [];
  const q = quietSettings(d);
  const out: { id: number; at: Date }[] = [];
  const today = todayISO();
  for (let day = 0; day < WATER_DAYS; day++) {
    const date = addDays(today, day);
    if (waterLoggedOn(d, date)) continue;
    WATER_TIMES.forEach((t, i) => {
      const min = parseHHMM(t)!;
      const at = new Date(now);
      at.setDate(at.getDate() + day);
      at.setHours(Math.floor(min / 60), min % 60, 0, 0);
      if (at.getTime() <= now.getTime() + 60_000) return;
      if (quietNow(q, at)) return;
      if (!expectHome(d, at, now)) return;
      out.push({ id: WATER_IDS[day * WATER_TIMES.length + i], at });
    });
  }
  return out;
}

/** Your day for the stretch nudge: from a little after you wake until an hour before bed. */
export function stretchWindow(d: AppData): { from: number; to: number } {
  const q = quietSettings(d);
  const wake = wakeFor(q, new Date());
  const bed = parseHHMM(q.bed) ?? 23 * 60;
  const from = (wake + (q.enabled && q.morning ? q.morningMin : 30) + 1440) % 1440;
  const to = (bed - 60 + 1440) % 1440;
  return { from, to };
}

interface StretchStatus { sensor: boolean; permission: boolean; enabled: boolean }
interface StretchNudgeApi {
  status(): Promise<StretchStatus>;
  requestPermission(): Promise<StretchStatus>;
  configure(o: { enabled: boolean; minutes: number; from: number; to: number }): Promise<StretchStatus>;
}
const Stretch = registerPlugin<StretchNudgeApi>('StretchNudge');

export const stretchAvailable = () => Capacitor.getPlatform() === 'android';

export async function stretchStatus(): Promise<StretchStatus | null> {
  if (!stretchAvailable()) return null;
  try { return await Stretch.status(); } catch { return null; }
}

/** Ask for the step counter permission (Android 10 and newer call it "physical activity"). */
export async function requestStretchPermission(): Promise<StretchStatus | null> {
  if (!stretchAvailable()) return null;
  try { return await Stretch.requestPermission(); } catch { return null; }
}

/** Tell the phone whether to check for long sitting, and when your day is. */
export async function syncStretch(d: AppData): Promise<void> {
  if (!stretchAvailable()) return;
  const b = bodyNudges(d);
  const { from, to } = stretchWindow(d);
  const enabled = b.stretch && d.settings.notificationsEnabled && featureOn(d, 'health');
  try {
    await Stretch.configure({ enabled, minutes: b.stretchMin, from, to });
  } catch {
    // an older app build without the stretch nudge: nothing to do
  }
}
