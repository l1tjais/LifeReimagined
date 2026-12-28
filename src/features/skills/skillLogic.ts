// Skills you're building, in tiny practice steps. A step is small enough to do
// in one short practice (5 to 20 minutes), away from the screen. The app only
// suggests steps for a few common skills it knows; for anything else it offers
// a plain first few steps you can rewrite. It never pretends to be a course.
import type { AppData, Skill, SkillStep } from '../../types';
import { lastNDays, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { featureOn } from '../../lib/features';
import { pathById, pathFor } from './skillPaths';

// ---------- Starter steps ----------
// The ready-made paths live in skillPaths.ts.

const GENERIC: string[] = [
  'Find one beginner guide: a book, a class or a person who knows',
  'Get what you need, borrow before you buy',
  'Try the very first basic for five minutes',
  'Do it again, a little slower and cleaner',
  'Learn the next basic',
  'Put the two together once',
];

/** Ready-made first steps for this skill, and whether they fit it or are general. */
export function starterSteps(name: string): { steps: string[]; fits: boolean; pathId?: string } {
  const p = pathFor(name);
  return p ? { steps: p.steps, fits: true, pathId: p.id } : { steps: GENERIC, fits: false };
}

/** Quick picks for "What do you want to get better at?". */
export const SKILL_EXAMPLES = ['Guitar', 'Drawing', 'Cooking', 'Running', 'Swimming', 'Birdwatching'];

/** The path a skill follows: the one it was picked from, or one that fits its name. */
export const skillPath = (k: Skill) => pathById(k.pathId) ?? pathFor(k.name);

/**
 * The next stage of the path, once every step is done: the path's next steps
 * that the skill doesn't have yet. Empty when there's nothing more to offer.
 */
export function nextStage(k: Skill): string[] {
  if (!k.steps.length || k.steps.some((s) => !s.doneAt)) return [];
  const p = skillPath(k);
  if (!p) return [];
  const have = new Set(k.steps.map((s) => s.title.trim().toLowerCase()));
  return p.next.filter((t) => !have.has(t.toLowerCase()));
}

export const toSteps = (titles: string[]): SkillStep[] => titles.map((title) => ({ id: uid(), title }));

// ---------- Where you are ----------

export const nextStep = (k: Skill): SkillStep | undefined => k.steps.find((s) => !s.doneAt);

export interface SkillStats {
  done: number;
  total: number;
  practices: number;
  minutes: number;
  /** Days with practice in the last seven. */
  week: number;
  /** One flag per day for the last seven, oldest first. */
  weekDays: boolean[];
  last?: string;
  /** Days since you last practiced; null if never. */
  since: number | null;
  practicedToday: boolean;
}

export function skillStats(k: Skill, today = todayISO()): SkillStats {
  const days = new Set(k.practice.map((p) => p.date));
  const weekDays = lastNDays(7, today).map((d) => days.has(d));
  const last = k.practice.reduce<string | undefined>((m, p) => (!m || p.date > m ? p.date : m), undefined);
  const since = last ? Math.round((new Date(today + 'T12:00:00').getTime() - new Date(last + 'T12:00:00').getTime()) / 86400000) : null;
  return {
    done: k.steps.filter((s) => s.doneAt).length,
    total: k.steps.length,
    practices: k.practice.length,
    minutes: k.practice.reduce((s, p) => s + p.minutes, 0),
    week: weekDays.filter(Boolean).length,
    weekDays,
    last,
    since,
    practicedToday: days.has(today),
  };
}

/** "Last practiced 2 days ago", in plain words. */
export function sinceLine(st: SkillStats): string {
  if (st.since === null) return 'Not practiced yet';
  if (st.since === 0) return 'Practiced today';
  if (st.since === 1) return 'Practiced yesterday';
  return `Last practiced ${st.since} days ago`;
}

export const minutesLine = (min: number): string =>
  min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

/** Skills in use: not set aside. */
export const activeSkills = (data: AppData): Skill[] => (data.skills ?? []).filter((k) => !k.resting);

/**
 * The skill to practice next: one with a step left, not practiced today,
 * longest since its last practice first. Falls back to any active skill
 * with a step left, so the card always has something to show.
 */
export function skillToPractice(data: AppData, today = todayISO()): Skill | undefined {
  const withStep = activeSkills(data).filter((k) => nextStep(k));
  const rank = (k: Skill) => {
    const st = skillStats(k, today);
    return st.since === null ? 9999 : st.since;
  };
  const fresh = withStep.filter((k) => !skillStats(k, today).practicedToday).sort((a, b) => rank(b) - rank(a));
  return fresh[0] ?? withStep[0];
}

/** For "I'm bored": the next tiny step of a skill you haven't practiced today. */
export function skillForBored(data: AppData, today = todayISO()): { skill: Skill; step: SkillStep } | null {
  if (!featureOn(data, 'focus.skills')) return null;
  const k = skillToPractice(data, today);
  if (!k || skillStats(k, today).practicedToday) return null;
  const step = nextStep(k);
  return step ? { skill: k, step } : null;
}

/** A gentle line under the card, from what really happened. Never guilt. */
export function encouragement(k: Skill, today = todayISO()): string {
  const st = skillStats(k, today);
  if (st.total > 0 && st.done === st.total) {
    const more = nextStage(k).length;
    return more ? `Every step done. The next ${more} are ready when you are.` : 'Every step done. Add the next few when you are ready.';
  }
  if (st.practicedToday) return 'Done for today. Small and often beats long and rare.';
  if (st.since !== null && st.since >= 7) return 'It has been a while. Start with the smallest bit, it still counts.';
  if (st.week >= 3) return `${st.week} days this week. It is becoming part of you.`;
  if (st.done > 0) return `${st.done} of ${st.total} steps done. One more today?`;
  if (k.why) return `For: ${k.why}`;
  return 'Five or ten minutes is enough. Phone face down.';
}

/** Add a practice, and tick the step if you finished it. Returns the new practice id. */
export function logPractice(d: AppData, skillId: string, minutes: number, stepId?: string, today = todayISO()): string | null {
  const k = d.skills.find((x) => x.id === skillId);
  if (!k) return null;
  const id = uid();
  k.practice.push({ id, date: today, minutes, stepId });
  if (stepId) {
    const s = k.steps.find((x) => x.id === stepId);
    if (s && !s.doneAt) s.doneAt = today;
  }
  return id;
}

/** Take a practice back (the toast's Undo). */
export function undoPractice(d: AppData, skillId: string, practiceId: string): void {
  const k = d.skills.find((x) => x.id === skillId);
  if (!k) return;
  const p = k.practice.find((x) => x.id === practiceId);
  k.practice = k.practice.filter((x) => x.id !== practiceId);
  if (p?.stepId) {
    const s = k.steps.find((x) => x.id === p.stepId);
    if (s) delete s.doneAt;
  }
}

export const newSkill = (name: string, minutes: number, steps: string[], why?: string, pathId?: string): Skill => ({
  id: uid(),
  name,
  pathId,
  why: why || undefined,
  minutes,
  steps: toSteps(steps),
  practice: [],
  createdAt: todayISO(),
});

