// Builds one ordered list of "what's in my day": habits, meals, tasks and
// the sun. Shared by the Today dashboard ("Later today") and Plans → My day.
import type { AppData, Habit } from '../types';
import { parseHHMM, todayISO } from './date';
import { checkedOn } from './selectors';
import { DEFAULT_COORDS, solarTimes } from './solar';

export type DayItemKind = 'habit' | 'meal' | 'task' | 'golden';

export interface DayItem {
  id: string;
  kind: DayItemKind;
  /** Minutes since midnight, or null for "any time today". */
  minute: number | null;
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
  if (/evening|night|bed/.test(name)) return (parseHHMM(sunset) ?? 22 * 60) - 30;
  if (h.kind === 'water') return null;
  if (h.kind === 'sleep') return (parseHHMM(sunset) ?? 22 * 60) - 30;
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
    items.push({
      id: `h-${h.id}`,
      kind: 'habit',
      minute: habitMinute(h, d.settings.sunsetTime),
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

  return items.sort((a, b) => (a.minute ?? 24 * 60) - (b.minute ?? 24 * 60));
}
