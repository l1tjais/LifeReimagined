// Chapters as a journey. Each chapter has three goals, all of them things you
// do away from the screen: time outside, nights of good sleep, days you moved,
// people you saw. Reaching two of the three clears the chapter, which is what
// opens the next one; a chapter that runs out of time without being cleared
// can be tried again (gentler, if you like) under the same number.
// Opening the app never counts for anything here.
import type { AppData, Chapter, ChapterGoal, ChapterGoalKind, ChapterLean, ChapterPace } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, todayISO } from '../../lib/date';
import { daysBetween } from './chapterLogic';

export const PACES: { id: ChapterPace; name: string; desc: string; scale: number }[] = [
  { id: 'gentle', name: 'Gentle', desc: 'For a busy or hard stretch', scale: 0.7 },
  { id: 'steady', name: 'Steady', desc: 'A real step up', scale: 1 },
  { id: 'stretch', name: 'Stretch', desc: 'Push yourself', scale: 1.35 },
];

/** Goals needed to clear a chapter. */
export const TO_CLEAR = 2;

// ---------- What each goal counts ----------

interface Range { from: string; to: string }
const inR = (r: Range) => (x: { date: string }) => x.date >= r.from && x.date <= r.to;
const distinct = (dates: string[]) => new Set(dates).size;

/** The screen-time line for "days under X h": a bit under your usual, or 3 h when there's nothing to go on. */
export function screenLimit(d: AppData, start: string): number {
  const before = d.screenLogs.filter((s) => s.date < start && s.date >= addDays(start, -28));
  if (before.length < 5) return 3;
  const avg = before.reduce((s, x) => s + x.hours, 0) / before.length;
  return Math.max(1, Math.round(avg * 0.8 * 2) / 2);
}

interface GoalMeta {
  icon: IconName;
  base: number; // steady target for a 3-month chapter
  label: (target: number, d: AppData, c: Chapter) => string;
  unit: (n: number) => string; // "12 h", "23 days"
  count: (d: AppData, c: Chapter, r: Range) => number;
  /** Fixed number, not scaled by the chapter's length. */
  fixed?: boolean;
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export const GOALS: Record<ChapterGoalKind, GoalMeta> = {
  outsideMin: {
    icon: 'Trees', base: 1200,
    label: (t) => `${Math.round(t / 60)} hours outside`,
    unit: (n) => `${Math.floor(n / 60)} h ${n % 60 ? `${Math.round(n % 60)} min` : ''}`.trim(),
    count: (d, _c, r) => d.outdoor.filter(inR(r)).reduce((s, o) => s + o.minutes, 0),
  },
  daysOut: {
    icon: 'Walk', base: 45,
    label: (t) => `Out of the house on ${t} days`, unit: days,
    count: (d, _c, r) => distinct(d.outdoor.filter(inR(r)).map((o) => o.date)),
  },
  newPlaces: {
    icon: 'MapPin', base: 3, fixed: true,
    label: (t) => `${t} new place${t === 1 ? '' : 's'}`, unit: (n) => `${n}`,
    count: (d, _c, r) => d.places.filter((p) => p.status !== 'want' && p.visits > 0 && (p.firstVisit ?? p.addedOn ?? p.lastVisit ?? '') >= r.from && (p.firstVisit ?? p.addedOn ?? p.lastVisit ?? '') <= r.to).length,
  },
  moveDays: {
    icon: 'Shoe', base: 36,
    label: (t) => `Move on ${t} days`, unit: days,
    count: (d, _c, r) => {
      const moving = new Set(d.habits.filter((h) => h.kind === 'movement').map((h) => h.id));
      return distinct([
        ...d.checks.filter((x) => moving.has(x.habitId)).filter(inR(r)).map((x) => x.date),
        ...(d.workouts ?? []).filter(inR(r)).map((w) => w.date),
        ...d.outdoor.filter((o) => o.kind === 'sport').filter(inR(r)).map((o) => o.date),
      ]);
    },
  },
  stepGoalDays: {
    icon: 'Activity', base: 30,
    label: (t) => `${t} days of 8,000 steps`, unit: days,
    count: (d, _c, r) => (d.stepDays ?? []).filter(inR(r)).filter((s) => s.steps >= 8000).length,
  },
  goodNights: {
    icon: 'Bed', base: 45,
    label: (t) => `${t} nights of 7+ hours sleep`, unit: (n) => `${n} night${n === 1 ? '' : 's'}`,
    count: (d, _c, r) => d.sleepLogs.filter(inR(r)).filter((s) => s.minutes >= 420).length,
  },
  lowScreenDays: {
    icon: 'Phone', base: 40,
    label: (t, d, c) => `${t} days under ${screenLimit(d, c.start)} h on screens`, unit: days,
    count: (d, c, r) => { const lim = screenLimit(d, c.start); return d.screenLogs.filter(inR(r)).filter((s) => s.hours <= lim).length; },
  },
  pausesChose: {
    icon: 'Shield', base: 15,
    label: (t) => `Pick your life over an app ${t} times`, unit: (n) => `${n} time${n === 1 ? '' : 's'}`,
    count: (d, _c, r) => d.appPauses.filter(inR(r)).filter((p) => p.need !== 'play' && p.need !== 'skip').length,
  },
  peopleMet: {
    icon: 'Message', base: 3, fixed: true,
    label: (t) => `See ${t} ${t === 1 ? 'person' : 'people'} in person`, unit: (n) => `${n}`,
    count: (d, _c, r) => d.people.filter((p) => p.lastMet && p.lastMet >= r.from && p.lastMet <= r.to).length,
  },
  noSpendDays: {
    icon: 'Wallet', base: 20,
    label: (t) => `${t} no-spend days`, unit: days,
    count: (d, _c, r) => {
      // Only days that are over count, and only once you log spending at all.
      const to = r.to < todayISO() ? r.to : addDays(todayISO(), -1);
      if (to < r.from || !d.transactions.some((x) => x.amountCents < 0)) return 0;
      const spent = new Set(d.transactions.filter((x) => x.amountCents < 0 && !x.recurring).map((x) => x.date));
      let n = 0;
      for (let day = r.from; day <= to; day = addDays(day, 1)) if (!spent.has(day)) n++;
      return n;
    },
  },
  goodDays: {
    icon: 'Sparkles', base: 30,
    label: (t) => `${t} days you rate 4 or 5`, unit: days,
    count: (d, _c, r) => d.ratings.filter(inR(r)).filter((x) => x.rating >= 4).length,
  },
  calmMoods: {
    icon: 'Smile', base: 40,
    label: (t) => `Feel good on ${t} days`, unit: days,
    count: (d, _c, r) => distinct(d.moods.filter(inR(r)).filter((m) => m.level >= 4).map((m) => m.date)),
  },
  practiceMin: {
    icon: 'Book', base: 900,
    label: (t) => `${Math.round(t / 60)} hours of practice`,
    unit: (n) => `${Math.floor(n / 60)} h ${n % 60 ? `${Math.round(n % 60)} min` : ''}`.trim(),
    count: (d, _c, r) => (d.skills ?? []).flatMap((s) => s.practice).filter(inR(r)).reduce((s, p) => s + p.minutes, 0)
      + d.focusSessions.filter(inR(r)).reduce((s, f) => s + f.minutes, 0),
  },
  practiceDays: {
    icon: 'Clock', base: 35,
    label: (t) => `Practise on ${t} days`, unit: days,
    count: (d, _c, r) => distinct([
      ...(d.skills ?? []).flatMap((s) => s.practice).filter(inR(r)).map((p) => p.date),
      ...d.focusSessions.filter(inR(r)).map((f) => f.date),
    ]),
  },
  smallSteps: {
    icon: 'Compass', base: 30,
    label: (t) => `Do one of its small things on ${t} days`, unit: days,
    count: (_d, c, r) => Object.keys(c.done ?? {}).filter((k) => k >= r.from && k <= r.to).length,
  },
};

/** The goals each theme picks from, best fit first. */
const LEAN_GOALS: Record<ChapterLean, ChapterGoalKind[]> = {
  outside: ['outsideMin', 'daysOut', 'newPlaces'],
  move: ['moveDays', 'stepGoalDays', 'outsideMin'],
  sleep: ['goodNights', 'goodDays', 'daysOut'],
  screens: ['lowScreenDays', 'pausesChose', 'daysOut'],
  people: ['peopleMet', 'daysOut', 'goodDays'],
  money: ['noSpendDays', 'goodDays', 'daysOut'],
  calm: ['calmMoods', 'goodDays', 'daysOut'],
  learn: ['practiceMin', 'practiceDays', 'goodDays'],
  own: ['goodDays', 'daysOut', 'calmMoods'],
};

/** The three goals for a new chapter. With small steps picked, one goal is doing them. */
export function makeGoals(d: AppData, lean: ChapterLean, start: string, end: string, pace: ChapterPace, hasSteps: boolean): ChapterGoal[] {
  const scale = PACES.find((p) => p.id === pace)?.scale ?? 1;
  const len = (daysBetween(start, end) + 1) / 91;
  let kinds = LEAN_GOALS[lean].filter((k) => k !== 'stepGoalDays' || (d.stepDays ?? []).length > 0);
  if (lean === 'outside' && d.places.length === 0) kinds = kinds.filter((k) => k !== 'newPlaces').concat('goodDays');
  if (lean === 'people' && d.people.length === 0) kinds = kinds.filter((k) => k !== 'peopleMet').concat('outsideMin');
  for (const k of ['daysOut', 'goodDays', 'outsideMin'] as const) if (!kinds.includes(k)) kinds.push(k);
  const picked = hasSteps ? [kinds[0], kinds[1], 'smallSteps' as const] : kinds.slice(0, 3);
  return picked.map((kind, i) => {
    const m = GOALS[kind];
    let base = m.base;
    // Time outside starts from what you already do, so it's a real step up for you.
    if (kind === 'outsideMin') {
      const before = d.outdoor.filter((o) => o.date < start && o.date >= addDays(start, -28)).reduce((s, o) => s + o.minutes, 0);
      if (before > 0) base = Math.max(base * 0.5, (before / 4) * 13 * 1.25);
    }
    if (kind === 'peopleMet' && d.people.length) base = Math.min(base, d.people.length);
    let target = base * scale * (m.fixed ? 1 : len);
    target = kind === 'outsideMin' || kind === 'practiceMin' ? Math.max(60, Math.round(target / 60) * 60) : Math.max(1, Math.round(target));
    if (kind === 'peopleMet' && d.people.length) target = Math.min(target, d.people.length);
    return { id: `g${i}-${kind}`, kind, target };
  });
}

/** A chapter's goals. Chapters started before goals existed get steady ones. */
export const goalsOf = (d: AppData, c: Chapter): ChapterGoal[] =>
  c.goals ?? makeGoals(d, c.lean, c.start, c.end, 'steady', c.steps.length > 0);

export interface GoalState {
  goal: ChapterGoal;
  label: string;
  icon: IconName;
  value: number;
  done: boolean;
  text: string; // "23 of 40 days"
  share: number; // 0..1
}

const rangeOf = (c: Chapter, today: string): Range => {
  const stop = c.closedOn && c.closedOn < c.end ? c.closedOn : c.end;
  return { from: c.start, to: today < stop ? today : stop };
};

export function goalStates(d: AppData, c: Chapter, today = todayISO()): GoalState[] {
  const r = rangeOf(c, today);
  return goalsOf(d, c).map((g) => {
    const m = GOALS[g.kind];
    const value = m.count(d, c, r);
    const done = !!c.reached?.[g.id] || value >= g.target;
    return {
      goal: g, label: m.label(g.target, d, c), icon: m.icon, value, done,
      text: `${m.unit(Math.min(value, g.target))} of ${m.unit(g.target)}`,
      share: Math.min(1, value / g.target),
    };
  });
}

/** Stars for a chapter: one per goal reached. */
export const starsOf = (d: AppData, c: Chapter, today = todayISO()): number =>
  goalStates(d, c, today).filter((g) => g.done).length;

/** Cleared: two of three goals reached. Older chapters closed without goals count when you said it went okay. */
export function isCleared(c: Chapter): boolean {
  if (c.clearedOn) return true;
  return !c.goals && !!c.closedOn && c.lookBack?.felt !== 'didnt';
}

/** The chapter's number in your story. A chapter that wasn't cleared keeps its number for the next try. */
export function chapterNumber(d: AppData, c: Chapter): number {
  return 1 + d.chapters.filter((x) => x.id !== c.id && x.start <= c.start && x.closedOn && isCleared(x)).length;
}

/** The number the next chapter will have. */
export const nextNumber = (d: AppData): number => 1 + d.chapters.filter((x) => x.closedOn && isCleared(x)).length;

/** Is this a second (or later) go at the same number? */
export function attemptOf(d: AppData, c: Chapter): number {
  const n = chapterNumber(d, c);
  return d.chapters.filter((x) => x.start <= c.start && chapterNumber(d, x) === n).length;
}

/** Where you are in your story, by chapters cleared. */
export function stageName(cleared: number): string {
  if (cleared >= 8) return 'Your own path';
  if (cleared >= 5) return 'Living it';
  if (cleared >= 3) return 'On your way';
  if (cleared >= 2) return 'Getting going';
  if (cleared >= 1) return 'Finding your feet';
  return 'Starting out';
}

/**
 * Saves goals reached since last time onto the open chapter (inside an update),
 * and marks it cleared when the second one is reached. Returns what's new.
 */
export function recordReached(d: AppData, today = todayISO()): { goals: string[]; cleared: boolean } {
  const c = d.chapters.find((x) => !x.closedOn);
  if (!c || today < c.start) return { goals: [], cleared: false };
  if (!c.goals) c.goals = goalsOf(d, c);
  const fresh: string[] = [];
  for (const g of goalStates(d, c, today)) {
    if (g.value >= g.goal.target && !c.reached?.[g.goal.id]) {
      c.reached = { ...(c.reached ?? {}), [g.goal.id]: today };
      fresh.push(g.label);
    }
  }
  let cleared = false;
  if (!c.clearedOn && Object.keys(c.reached ?? {}).length >= TO_CLEAR) { c.clearedOn = today; cleared = true; }
  return { goals: fresh, cleared };
}

/** True when something new should be saved (so Today only writes when it must). */
export function hasNewlyReached(d: AppData, today = todayISO()): boolean {
  const c = d.chapters.find((x) => !x.closedOn);
  if (!c || today < c.start) return false;
  if (!c.goals) return true;
  return goalStates(d, c, today).some((g) => g.value >= g.goal.target && !c.reached?.[g.goal.id]);
}

/** "★★☆" */
export const starText = (n: number, of = 3): string => '★'.repeat(Math.min(n, of)) + '☆'.repeat(Math.max(0, of - n));
