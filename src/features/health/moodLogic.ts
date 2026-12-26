import { addDays, todayISO } from '../../lib/date';
import type { AppData } from '../../types';

// Mood in one tap, and what lifts it.
//
// A day's mood is the average of that day's taps. Days with no taps fall back
// to the day rating from Life ("How was today?"), since that is the same
// feeling looked at once, at the end of the day. That way the two never ask
// you twice: tap during the day, or just rate the evening, and both count.

export const MOOD_LEVELS = [
  { level: 1, label: 'Rough', color: 'var(--bad)', soft: 'var(--bad-soft)' },
  { level: 2, label: 'Low', color: 'var(--bad)', soft: 'var(--bad-soft)' },
  { level: 3, label: 'Okay', color: 'var(--warn)', soft: 'var(--warn-soft)' },
  { level: 4, label: 'Good', color: 'var(--good)', soft: 'var(--good-soft)' },
  { level: 5, label: 'Great', color: 'var(--good)', soft: 'var(--good-soft)' },
] as const;

export const moodMeta = (level: number) =>
  MOOD_LEVELS.find((l) => l.level === Math.round(level)) ?? MOOD_LEVELS[2];

/** The day's mood: average of the taps, else the evening day rating, else null. */
export function moodOn(d: AppData, date: string): number | null {
  const taps = (d.moods ?? []).filter((m) => m.date === date);
  if (taps.length) return taps.reduce((s, m) => s + m.level, 0) / taps.length;
  const r = d.ratings.find((x) => x.date === date);
  return r ? r.rating : null;
}

export interface MoodLift {
  id: string;
  label: string; // plain words: "20+ minutes outside"
  lift: number; // how much higher mood is on those days (1–5 scale)
  yesDays: number;
}

/** Days that need a mood before the lifts can say anything. */
export const MOOD_MIN_DAYS = 6;

/** Compare mood on days with and without each thing. Strongest lifts first. */
export function moodLifts(d: AppData, days = 60, today = todayISO()): { scored: number; lifts: MoodLift[] } {
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) dates.push(addDays(today, -i));

  const active = d.habits.filter((h) => !h.archived);
  const keystone = active.find((h) => h.keystone);
  const sleepGoalMin = (d.settings.sleepGoalHours || 7.5) * 60 - 30; // within half an hour counts
  const waterGoal = d.settings.waterGoal || 8;

  type Row = { mood: number; facts: Record<string, boolean | null> };
  const rows: Row[] = [];
  for (const date of dates) {
    const mood = moodOn(d, date);
    if (mood === null) continue;
    const outMin = d.outdoor.filter((o) => o.date === date).reduce((s, o) => s + o.minutes, 0);
    const sleep = d.sleepLogs.find((s) => s.date === date);
    const screen = d.screenLogs.find((s) => s.date === date);
    const done = active.filter((h) => d.checks.some((c) => c.habitId === h.id && c.date === date)).length;
    const water = d.water.filter((w) => w.date === date).reduce((s, w) => s + w.glasses, 0);
    rows.push({
      mood,
      facts: {
        outside: outMin >= 20,
        sleep: sleep ? sleep.minutes >= sleepGoalMin : null,
        screens: screen ? screen.hours <= 4 : null,
        keystone: keystone ? d.checks.some((c) => c.habitId === keystone.id && c.date === date) : null,
        habits: active.length ? done >= Math.ceil(active.length / 2) : null,
        light: d.lightChecks.some((l) => l.date === date && l.minutes > 0),
        focus: d.focusSessions.some((f) => f.date === date),
        water: water >= waterGoal,
      },
    });
  }

  const LABELS: Record<string, string> = {
    outside: '20+ minutes outside',
    sleep: 'A good night of sleep',
    screens: 'Screens under 4 hours',
    keystone: keystone ? `${keystone.name} done` : 'Keystone habit done',
    habits: 'Most habits done (tiny counts)',
    light: 'Morning light',
    focus: 'A focus session',
    water: 'Enough water',
  };

  if (rows.length < MOOD_MIN_DAYS) return { scored: rows.length, lifts: [] };

  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const lifts: MoodLift[] = [];
  for (const id of Object.keys(LABELS)) {
    const yes = rows.filter((r) => r.facts[id] === true).map((r) => r.mood);
    const no = rows.filter((r) => r.facts[id] === false).map((r) => r.mood);
    if (yes.length < 3 || no.length < 3) continue;
    const lift = avg(yes) - avg(no);
    if (lift >= 0.3) lifts.push({ id, label: LABELS[id], lift, yesDays: yes.length });
  }
  lifts.sort((a, b) => b.lift - a.lift);
  return { scored: rows.length, lifts: lifts.slice(0, 3) };
}
