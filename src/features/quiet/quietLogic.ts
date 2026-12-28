// Phone-free mornings and bedtimes. From bedtime until a little after you wake
// up, the app is only a calm clock with one gentle line. This file works out
// when that is; QuietClock.tsx draws it and QuietSettings.tsx changes it.
import type { AppData, QuietSettings } from '../../types';
import { parseHHMM } from '../../lib/date';

export const QUIET_DEFAULTS: QuietSettings = {
  enabled: true,
  morning: true,
  night: true,
  wake: '07:00',
  bed: '23:00',
  morningMin: 30,
};

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/** Average clock time of a list of HH:mm times, read around a centre so 23:30 and 00:30 average to midnight. */
function averageTime(times: string[], around: number): string | null {
  const mins = times.map(parseHHMM).filter((m): m is number => m !== null);
  if (mins.length < 3) return null;
  const shifted = mins.map((m) => {
    let d = m - around;
    if (d > 720) d -= 1440;
    if (d < -720) d += 1440;
    return d;
  });
  const avg = shifted.reduce((a, b) => a + b, 0) / shifted.length;
  // Round to the nearest quarter hour so it reads like a time you'd pick.
  return hhmm(Math.round((around + avg) / 15) * 15);
}

/**
 * Your settings, with anything not set yet filled in. Until you pick times,
 * bed and wake come from your last two weeks of sleep logs (at least three),
 * otherwise 23:00 and 07:00.
 */
export function quietSettings(data: AppData): QuietSettings {
  const saved = data.settings.quiet;
  if (saved) return { ...QUIET_DEFAULTS, ...saved };
  const recent = [...data.sleepLogs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
  return {
    ...QUIET_DEFAULTS,
    bed: averageTime(recent.map((l) => l.bedTime), 23 * 60) ?? QUIET_DEFAULTS.bed,
    wake: averageTime(recent.map((l) => l.wakeTime), 7 * 60) ?? QUIET_DEFAULTS.wake,
  };
}

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** The wake-up time for the morning of this date (weekends can be later). */
export function wakeFor(s: QuietSettings, day: Date): number {
  const w = isWeekend(day) && s.weekendWake ? parseHHMM(s.weekendWake) : null;
  return w ?? parseHHMM(s.wake) ?? 7 * 60;
}

export interface QuietNow {
  kind: 'morning' | 'night';
  /** When the clock steps aside again. */
  until: Date;
  /** The phone is charging at night: a dim bedside clock that keeps the screen on. */
  bedside?: boolean;
}

const at = (day: Date, min: number) => {
  const d = new Date(day);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d;
};

/** Is it a phone-free time right now? Null when it isn't (or it's switched off). */
export function quietNow(s: QuietSettings, now: Date = new Date()): QuietNow | null {
  if (!s.enabled || (!s.morning && !s.night)) return null;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const len = s.morning ? Math.max(5, Math.min(180, s.morningMin || 30)) : 0;
  const today = now;
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const wakeToday = wakeFor(s, today);
  const bed = parseHHMM(s.bed);

  // The morning: from your wake-up time, for the length you picked.
  if (s.morning && nowMin >= wakeToday && nowMin < wakeToday + len) {
    return { kind: 'morning', until: at(today, wakeToday + len) };
  }

  // The night: from bedtime until you wake up (then the morning carries on).
  if (s.night && bed !== null) {
    // Bedtime before midnight, e.g. 23:00 → 07:00.
    if (bed > wakeToday) {
      if (nowMin >= bed) return { kind: 'night', until: at(tomorrow, wakeFor(s, tomorrow) + len) };
      if (nowMin < wakeToday) return { kind: 'night', until: at(today, wakeToday + len) };
    } else if (bed < wakeToday && nowMin >= bed && nowMin < wakeToday) {
      // Bedtime after midnight, e.g. 01:00 → 09:00.
      return { kind: 'night', until: at(today, wakeToday + len) };
    }
  }
  return null;
}

/**
 * From bedtime until you wake up (no morning stretch), whether or not the
 * phone-free times are on. The bedside clock uses it while the phone charges.
 */
export function nightWindow(s: QuietSettings, now: Date = new Date()): Date | null {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const bed = parseHHMM(s.bed);
  if (bed === null) return null;
  const wakeToday = wakeFor(s, now);
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  if (bed > wakeToday) {
    if (nowMin >= bed) return at(tomorrow, wakeFor(s, tomorrow));
    if (nowMin < wakeToday) return at(now, wakeToday);
  } else if (bed < wakeToday && nowMin >= bed && nowMin < wakeToday) {
    return at(now, wakeToday);
  }
  return null;
}

/** "07:30", the way the rest of the app writes times. */
export const clockText = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const MORNING_LINES = [
  'The first half hour is yours, not the phone’s.',
  'Water, a window, a stretch. The phone can wait.',
  'Get some daylight on your face first.',
  'Breakfast tastes better without a screen.',
  'Open a window and see what kind of day it is.',
  'Nothing in here is more important than waking up properly.',
  'Wake up slowly. The day will still be there.',
];

const NIGHT_LINES = [
  'Nothing in here needs you until morning.',
  'Whatever it is, it will still be here tomorrow.',
  'The day is done. You did enough.',
  'Put the phone on the charger, away from the bed.',
  'A few pages of a book, or just let your mind wander.',
  'Tomorrow starts better when tonight ends here.',
  'Lights low, screen off. Good night.',
];

// For the bedside clock: the phone is already on the charger, so no line asks for that.
const BEDSIDE_LINES = [
  'Nothing in here needs you until morning.',
  'Whatever it is, it will still be here tomorrow.',
  'The day is done. You did enough.',
  'Let your mind wander. Sleep finds you there.',
  'Tomorrow starts better when tonight ends here.',
  'Lights low, eyes closed. Good night.',
];

/** One gentle line, the same all morning (or night) so it doesn't feel like a feed. */
export function gentleLine(kind: QuietNow['kind'] | 'bedside', now: Date = new Date()): string {
  const lines = kind === 'morning' ? MORNING_LINES : kind === 'bedside' ? BEDSIDE_LINES : NIGHT_LINES;
  // A night that runs past midnight keeps the line it started with.
  const ref = new Date(now);
  if (kind !== 'morning' && now.getHours() < 12) ref.setDate(ref.getDate() - 1);
  const dayNo = Math.floor(new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime() / 86_400_000);
  return lines[((dayNo % lines.length) + lines.length) % lines.length];
}

/** A reminder that would land in a phone-free time waits until it's over. */
export function afterQuiet(data: AppData, at: Date): Date {
  const q = quietNow(quietSettings(data), at);
  return q ? q.until : at;
}

/** Is this daily clock time (minutes since midnight) inside a phone-free time? */
export function quietAtMinute(data: AppData, minute: number): boolean {
  const d = new Date();
  d.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
  return quietNow(quietSettings(data), d) !== null;
}
