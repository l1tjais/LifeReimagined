// Builds one ordered list of "what's in my day": school, habits, meals, tasks
// and the sun. Shared by the Today dashboard ("Later today") and Plans → My day.
import type { AppData, Habit } from '../types';
import { addDays, parseHHMM, todayISO } from './date';
import { checkedOn } from './selectors';
import { DEFAULT_COORDS, solarTimes } from './solar';
import { schoolDay, schoolLine } from '../features/plans/schoolLogic';
import { featureOn } from './features';
import type { FeatureId } from './features';

export type DayItemKind = 'school' | 'habit' | 'meal' | 'task' | 'golden';

export interface DayItem {
  id: string;
  kind: DayItemKind;
  /** Minutes since midnight, or null for "any time today". */
  minute: number | null;
  /** When it ends, for things that take a known stretch of time (school). */
  end?: number;
  /** True when the time comes from your own history rather than a guess. */
  learned?: boolean;
  title: string;
  sub?: string;
  done: boolean;
  /** Colour token key ('accent' | 'sand' | 'good' | 'warn' | 'bad'). */
  color: string;
  icon: string;
  habitId?: string;
  taskId?: string;
}

const MEAL_TIME: Record<string, number> = { breakfast: 8 * 60, lunch: 12 * 60 + 30, snack: 16 * 60, dinner: 19 * 60 };

/** Current local time as HH:mm, stored on a habit tick so the app can learn your rhythm. */
export const nowHHMM = (d = new Date()): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/**
 * When you usually tick this habit, learned on this device from your own
 * history (last 60 days). Weekdays and weekends are learned apart once there
 * are enough ticks for each. Null until there are at least 3 timed ticks.
 */
export function learnedHabitMinute(d: AppData, habitId: string, date = todayISO()): number | null {
  const since = addDays(date, -60);
  const timed = d.checks
    .filter((c) => c.habitId === habitId && c.at && c.date >= since)
    .map((c) => ({ min: parseHHMM(c.at), weekend: isWeekend(c.date) }))
    .filter((x): x is { min: number; weekend: boolean } => x.min !== null);
  if (timed.length < 3) return null;
  const today = isWeekend(date);
  const same = timed.filter((x) => x.weekend === today).map((x) => x.min);
  const pool = same.length >= 3 ? same : timed.map((x) => x.min);
  return Math.round(median(pool) / 5) * 5;
}

const isWeekend = (iso: string): boolean => {
  const day = new Date(iso + 'T12:00:00').getDay();
  return day === 0 || day === 6;
};

/** Lights out, sleep, bed: habits that belong at the end of the day, whatever their type. */
export function isSleepHabit(h: Habit): boolean {
  return h.kind === 'sleep' || /lights?\s*out|\bbed|sleep|wind\s*down|phone away/i.test(h.name);
}

/** About an hour after your digital sunset, never after midnight. */
function bedtimeMinute(sunset: string | undefined): number {
  return Math.min(23 * 60 + 45, (parseHHMM(sunset) ?? 22 * 60) + 60);
}

// Habits have no clock time, so give each a sensible place in the day.
export function habitMinute(h: Habit, sunset: string | undefined): number | null {
  const name = h.name.toLowerCase();
  const by = name.match(/\bby\s+(\d{1,2})(?::(\d{2}))?/);
  if (by) {
    let hr = Number(by[1]);
    if (hr < 12 && (h.kind === 'sleep' || hr <= 6)) hr += 12;
    return Math.min(23 * 60 + 59, hr * 60 + Number(by[2] ?? 0));
  }
  if (/morning|wake|sunrise/.test(name)) return 7 * 60 + 30;
  if (/lunch|noon/.test(name)) return 12 * 60 + 30;
  if (isSleepHabit(h)) return bedtimeMinute(sunset);
  if (/evening|night/.test(name)) return (parseHHMM(sunset) ?? 22 * 60) - 30;
  if (h.kind === 'water') return null;
  return 18 * 60;
}

export const fmtMinute = (m: number): string =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function solarToday(d: AppData, now = new Date()) {
  const lat = d.settings.locationLat ?? DEFAULT_COORDS.lat;
  const lon = d.settings.locationLon ?? DEFAULT_COORDS.lon;
  return solarTimes(now, lat, lon);
}

export function buildDay(d: AppData, now = new Date()): DayItem[] {
  const t = todayISO();
  const items: DayItem[] = [];
  const waterToday = d.water.filter((w) => w.date === t).reduce((s, w) => s + w.glasses, 0);
  const waterGoal = d.settings.waterGoal || 8;

  for (const h of d.habits.filter((x) => !x.archived)) {
    // A time you picked wins; otherwise the time you usually do it; otherwise a sensible guess.
    const picked = parseHHMM(h.at);
    let learned = picked === null ? learnedHabitMinute(d, h.id, t) : null;
    // Ticking "lights out" the next morning shouldn't teach the app that bedtime is in the morning.
    if (learned !== null && isSleepHabit(h) && learned < 19 * 60) learned = null;
    items.push({
      id: `h-${h.id}`,
      kind: 'habit',
      minute: picked ?? learned ?? habitMinute(h, d.settings.sunsetTime),
      learned: learned !== null,
      title: h.name,
      sub: h.kind === 'water' ? `${waterToday} of ${waterGoal} glasses` : h.keystone ? 'Keystone habit' : undefined,
      done: checkedOn(d, h.id, t),
      color: h.color || 'good',
      icon: h.icon,
      habitId: h.id,
    });
  }

  for (const m of d.mealPlan.filter((x) => x.date === t)) {
    const r = d.recipes.find((x) => x.id === m.recipeId);
    if (!r) continue;
    const minute = MEAL_TIME[m.slot] ?? 12 * 60;
    items.push({
      id: `m-${m.id}`,
      kind: 'meal',
      minute,
      title: r.name,
      sub: `${m.slot[0].toUpperCase()}${m.slot.slice(1)} · ${r.kcal} kcal`,
      done: now.getHours() * 60 + now.getMinutes() > minute + 60,
      color: 'sand',
      icon: 'ChefHat',
    });
  }

  for (const k of d.tasks.filter((x) => x.date === t || (!x.done && x.date && x.date < t))) {
    items.push({
      id: `t-${k.id}`,
      kind: 'task',
      minute: k.date === t ? parseHHMM(k.time) : null,
      title: k.title,
      sub: k.date && k.date < t ? 'Carried over' : undefined,
      done: k.done,
      color: 'accent',
      icon: 'CalendarCheck',
      taskId: k.id,
    });
  }

  // School is one block, first class to last; Plans → School and My day show the classes inside it.
  const school = schoolDay(d, t);
  if (school) {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    items.push({
      id: 'school',
      kind: 'school',
      minute: school.start,
      end: school.end,
      title: `School until ${fmtMinute(school.end)}`,
      sub: schoolLine(d, now),
      done: nowMin >= school.end,
      color: 'accent',
      icon: 'School',
    });
  }

  const solar = solarToday(d, now);
  if (solar) {
    items.push({
      id: 'golden',
      kind: 'golden',
      minute: solar.goldenHourStartMin,
      title: 'Golden hour',
      sub: 'Best light of the day for a walk',
      done: now.getHours() * 60 + now.getMinutes() > solar.sunsetMin,
      color: 'warn',
      icon: 'Sun',
    });
  }

  // Leave out the parts you switched off in Settings > What you use.
  const KIND_FEATURE: Partial<Record<DayItem['kind'], FeatureId>> = {
    habit: 'health.habits', meal: 'meals', task: 'plans', school: 'plans.school', golden: 'life.outside',
  };
  return items
    .filter((i) => { const f = KIND_FEATURE[i.kind]; return !f || featureOn(d, f); })
    .sort((a, b) => (a.minute ?? 24 * 60) - (b.minute ?? 24 * 60));
}
