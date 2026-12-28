// Rough days (idea 76) and big wins (idea 77).
//
// A rough day cuts Today down to three small things: one for your body, one small step,
// and one that gets you a little out of your head (outside, a person, or a real rest).
// Each slot can be swapped. Ticking a thing logs what it is (a glass of water, five
// minutes outside, a habit's tiny version), so nothing has to be entered twice.
//
// Big wins are things you did that you can be proud of. You write them yourself, and the
// app spots a few from what you logged (a first visit, a finished book, a chapter that
// went well) for you to keep or wave off. On a rough or low day they come back to you.
import type { AppData, RoughDay, RoughThing, Win } from '../../types';
import { addDays, isPastSunset, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { checkedOn, energyToday, habitsToday } from '../../lib/selectors';
import { featureOn } from '../../lib/features';
import { liftFor } from '../about/learn';
import { energyForecast, whatHelped } from '../about/learnMore';

/** Today's rough day, if you started one today. */
export function roughToday(d: AppData, t = todayISO()): RoughDay | null {
  const r = d.settings.roughDay;
  return r && r.date === t && Array.isArray(r.things) && r.things.length ? r : null;
}

export type RoughSignal = 'mood' | 'energy' | 'forecast';

/** Why today looks hard, if it does: a low mood or energy logged today, or a low energy forecast. */
export function roughSignal(d: AppData, now = new Date()): RoughSignal | null {
  const t = todayISO();
  const lastMood = d.moods.filter((m) => m.date === t).sort((a, b) => a.at.localeCompare(b.at)).pop();
  if (lastMood && lastMood.level <= 2) return 'mood';
  const e = energyToday(d);
  if (e !== null && e <= 2) return 'energy';
  if (energyForecast(d, now)?.level === 'low') return 'forecast';
  return null;
}

type Candidate = Omit<RoughThing, 'id' | 'done'>;

/**
 * What could go in each of the three slots, best first. Only real things: your own
 * habits' tiny versions, your own people, what you said lifts you, what helped before.
 */
export function roughSlots(d: AppData, now = new Date()): Candidate[][] {
  const t = todayISO();
  const hour = now.getHours();
  const light = hour >= 7 && hour < 19 && !isPastSunset(d.settings.sunsetTime, now);
  const on = (id: Parameters<typeof featureOn>[1]) => featureOn(d, id);

  // 1. Your body: water, food, a wash.
  const body: Candidate[] = [];
  if (on('health.water')) body.push({ title: 'Drink a glass of water', kind: 'water' });
  body.push({ title: 'Eat something, even something small', kind: 'plain' });
  body.push({ title: 'Have a shower, or just wash your face', kind: 'plain' });
  body.push({ title: 'Put on clean clothes', kind: 'plain' });

  // 2. One small step: what helped before, a habit's tiny version, the first step of a task.
  const step: Candidate[] = [];
  const helped = whatHelped(d, t);
  const again = 'It helped last time.';
  const helpedHabit = helped?.kind === 'habit' ? habitsToday(d).find((h) => `"${h.name}"` === helped.label && !checkedOn(d, h.id, t)) : undefined;
  if (helpedHabit && on('health.habits')) step.push({ title: `${helpedHabit.tiny ?? helpedHabit.name}. ${again}`, kind: 'habit', ref: helpedHabit.id });
  if (helped?.kind === 'focus' && on('focus.timer')) step.push({ title: `Ten minutes on one thing, nothing else. ${again}`, kind: 'plain' });
  if (helped?.kind === 'rest') step.push({ title: `A real rest, away from screens. ${again}`, kind: 'plain' });
  if (helped?.kind === 'step') step.push({ title: `One small step on something waiting. ${again}`, kind: 'plain' });
  if (on('health.habits')) {
    for (const h of habitsToday(d)) {
      if (h.tiny && h.id !== helpedHabit?.id && !checkedOn(d, h.id, t)) step.push({ title: h.tiny, kind: 'habit', ref: h.id });
    }
  }
  const lift = liftFor(d, t);
  if (lift) step.push({ title: `Ten minutes of ${lift.toLowerCase()}`, kind: 'plain' });
  if (on('plans')) {
    for (const k of d.tasks.filter((x) => !x.done && x.date && x.date <= t && x.firstStep)) {
      step.push({ title: `Just the first step: ${lowerFirst(k.firstStep!)}`, kind: 'task', ref: k.id });
    }
  }
  step.push({ title: 'Put five things back where they belong', kind: 'plain' });
  step.push({ title: 'Open a window and stretch for a minute', kind: 'plain' });

  // 3. A little out of your head: outside, a person, or a real rest.
  const out: Candidate[] = [];
  const outsideHelped = helped?.kind === 'outside';
  if (light && on('life.outside')) out.push({ title: outsideHelped ? 'Step outside for five minutes. It helped last time.' : 'Step outside for five minutes', kind: 'outside' });
  if (on('life.people')) {
    const due = [...d.people].sort((a, b) => (a.lastContact ?? '').localeCompare(b.lastContact ?? ''));
    for (const p of due.slice(0, 2)) out.push({ title: `Send ${p.name} one message`, kind: 'person', ref: p.id });
  }
  if (helped?.kind === 'person' && out.length > 1) out.unshift(out.splice(out.findIndex((c) => c.kind === 'person'), 1)[0]);
  out.push({ title: 'Lie down for ten minutes, phone in another room', kind: 'plain' });
  if (!light || !on('life.outside')) out.push({ title: 'Sit by a window for a few minutes', kind: 'plain' });

  return [body, step, out];
}

/** The three things a rough day starts with: the first of each slot. */
export function firstThree(d: AppData, now = new Date()): RoughThing[] {
  return roughSlots(d, now).map((slot) => ({ ...slot[0], id: uid() }));
}

/** The next idea for one slot, after the one shown now. */
export function swapThing(d: AppData, slot: number, current: RoughThing, now = new Date()): RoughThing {
  const list = roughSlots(d, now)[slot] ?? [];
  if (!list.length) return current;
  const i = list.findIndex((c) => c.title === current.title);
  const next = list[(i + 1) % list.length];
  return { ...next, id: uid() };
}

// ---------- Big wins ----------

/** A win the app spotted in what you logged, for you to keep or wave off. */
export interface SpottedWin { key: string; date: string; text: string; from: NonNullable<Win['from']> }

const norm = (s: string) => s.trim().toLowerCase();

/** Wins spotted in the last few months that you haven't kept or waved off yet. Newest first. */
export function spottedWins(d: AppData, t = todayISO()): SpottedWin[] {
  const since = addDays(t, -120);
  const skip = new Set(d.settings.winSkips ?? []);
  const have = new Set(d.wins.map((w) => norm(w.text)));
  const out: SpottedWin[] = [];

  const big = d.settings.bigThing;
  if (big?.doneAt && big.text.trim()) out.push({ key: `big-${big.date}`, date: big.date, text: big.text.trim(), from: 'bigThing' });
  for (const p of d.places) {
    if (p.status !== 'want' && p.firstVisit && p.firstVisit >= since) out.push({ key: `place-${p.id}`, date: p.firstVisit, text: `Went to ${p.name} for the first time`, from: 'place' });
  }
  for (const b of d.books) {
    if (b.finishedAt && b.finishedAt >= since) out.push({ key: `book-${b.id}`, date: b.finishedAt, text: `Finished reading ${b.title}`, from: 'book' });
  }
  for (const c of d.chapters) {
    if (c.closedOn && c.closedOn >= since && c.lookBack?.felt === 'better') out.push({ key: `chapter-${c.id}`, date: c.closedOn, text: `Saw a whole chapter through: ${c.title}`, from: 'chapter' });
  }
  for (const s of d.skills) {
    const dates = s.steps.map((x) => x.doneAt).filter((x): x is string => !!x).sort();
    if (s.steps.length >= 3 && dates.length === s.steps.length && dates[dates.length - 1] >= since) {
      out.push({ key: `skill-${s.id}`, date: dates[dates.length - 1], text: `Learned every step of ${s.name}`, from: 'skill' });
    }
  }
  for (const e of d.about?.experiments ?? []) {
    if (e.end >= since && e.doneDays >= Math.ceil(e.days * 0.7)) out.push({ key: `exp-${e.id}-${e.start}`, date: e.end, text: `Kept up “${e.title}” for ${e.doneDays} of ${e.days} days`, from: 'experiment' });
  }
  for (const r of d.reviews) {
    const line = (r.wins ?? '').split(/\n|;/).map((x) => x.trim()).find((x) => x.length >= 4);
    if (line && r.weekOf >= since) out.push({ key: `review-${r.id}`, date: r.weekOf, text: line.slice(0, 140), from: 'review' });
  }

  return out
    .filter((w) => !skip.has(w.key) && !have.has(norm(w.text)))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** A few wins to show on a hard day. The same ones all day, a different set tomorrow. */
export function winsToShow(d: AppData, n = 3, t = todayISO()): Win[] {
  const all = [...d.wins].sort((a, b) => a.date.localeCompare(b.date));
  if (all.length <= n) return all.reverse();
  const day = Math.floor(new Date(t + 'T12:00:00').getTime() / 86400000);
  const start = ((day * 7) % all.length + all.length) % all.length;
  return Array.from({ length: n }, (_, i) => all[(start + i) % all.length]);
}

/** "3 weeks ago", "last month", for a win's date. */
export function whenAgo(date: string, t = todayISO()): string {
  const days = Math.round((new Date(t + 'T12:00:00').getTime() - new Date(date + 'T12:00:00').getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'last week';
  if (days < 31) return `${Math.round(days / 7)} weeks ago`;
  if (days < 60) return 'last month';
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  return days < 730 ? 'a year ago' : `${Math.round(days / 365)} years ago`;
}

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
