// The thinking behind Plans: tiny first steps, moving things on without guilt,
// the five-minute Sunday plan and ideas for free time. Like the pause, it only
// suggests real things the app knows (your places, people, books, plans) or
// ideas that are true anywhere. It never makes up a place.
import type { AppData, Task } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, isoOf, parseHHMM, todayISO } from '../../lib/date';
import { buildDay, fmtMinute, isSleepHabit, habitMinute, learnedHabitMinute } from '../../lib/dayplan';
import { OTHER_STEP, lightLeft, peopleToReach, placesToGo, stepTopics, lookBack } from '../pause/logic';

// ---------- Tiny first steps ----------
export interface FirstStep { step: string; smaller: string }

const TASK_STEPS: { test: RegExp; step: string; smaller: string }[] = [
  { test: /dentist|doctor|appointment|book (a|an|the)|haircut|vet\b/i, step: 'Find the number or the booking page and save it.', smaller: 'Search for the name. That is the whole step.' },
  { test: /\b(pay|bill|tax|taxes|invoice|bank|insurance|budget)\b/i, step: 'Open it and just look at the amount and the date.', smaller: 'Put the letter or the tab where you will see it.' },
  { test: /\b(cv|resume|apply|application|job|cover letter)\b/i, step: 'Open the file and fix one line.', smaller: 'Open the file. Fixing can wait.' },
  { test: /\b(form|paperwork|documents?|admin|sign)\b/i, step: 'Fill in only your name and the date.', smaller: 'Find the form and put it on the table.' },
  { test: /\b(laundry|wash|clean|tidy|dishes|vacuum|hoover|declutter|room|kitchen)\b/i, step: 'Clear one surface. Only one.', smaller: 'Put away three things. Then stop.' },
  { test: /\b(gym|run|walk|workout|train|exercise|swim|bike|yoga|stretch)\b/i, step: 'Put your shoes on and walk to the door.', smaller: 'Lay out your clothes for it.' },
  { test: /\b(cook|meal|dinner|lunch|groceries|shopping|shop)\b/i, step: 'Look in the fridge and write down what is missing.', smaller: 'Take one thing out for later.' },
  { test: /\b(call|text|message|reply|email|write to|answer)\b/i, step: 'Write the first line. You can send it later.', smaller: 'Open the chat. Writing can wait.' },
  { test: /\b(read|study|learn|course|homework|practice|revise)\b/i, step: 'Open it and do two minutes, then decide.', smaller: 'Put it on the table, open at the right page.' },
  { test: /\b(fix|repair|build|assemble)\b/i, step: 'Get out the tools you need and set them down.', smaller: 'Find out where the tools are.' },
];

/** A tiny first move for a task, from its words. Reuses the pause's steps where they fit. */
export function suggestFirstStep(task: Pick<Task, 'title'>, data: AppData): FirstStep {
  const hit = TASK_STEPS.find((s) => s.test.test(task.title));
  if (hit) return { step: hit.step, smaller: hit.smaller };
  const topic = stepTopics(data).find((t) => t.label.toLowerCase().split(/[ ,]+/).some((w) => w.length > 3 && task.title.toLowerCase().includes(w)));
  if (topic) return { step: topic.step, smaller: topic.smaller };
  return OTHER_STEP;
}

/** Something that has slid a few times, or waited a while, gets a gentle "make it smaller". */
export function feelsStuck(task: Task, today = todayISO()): boolean {
  if (task.done || task.firstStep) return false;
  if ((task.moved ?? 0) >= 2) return true;
  return !!task.date && task.date <= addDays(today, -3);
}

// ---------- Moving things on ----------
/** Things from earlier days that are still open. */
export const fromBefore = (d: AppData, today = todayISO()) => d.tasks.filter((t) => !t.done && t.date && t.date < today);

/** Today's open things, once the evening is here. */
export function leftToday(d: AppData, now = new Date()): Task[] {
  if (now.getHours() < 18) return [];
  const today = isoOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // A plan for 21:00 still has its time, so leave it on today.
  return d.tasks.filter((t) => !t.done && t.date === today && (parseHHMM(t.time) ?? 0) <= nowMin);
}

/** Move a task to another day (or someday). Remembers that it slid, never as a score. */
export function moveTask(d: AppData, id: string, to: string | undefined) {
  const t = d.tasks.find((x) => x.id === id);
  if (!t) return;
  if (to === undefined || (t.date && to > t.date)) t.moved = (t.moved ?? 0) + 1;
  t.date = to;
}

// ---------- The five-minute week ----------
/** The Monday of the week to plan: next week on Sunday, this week otherwise. */
export function weekToPlan(now = new Date()): string {
  const day = now.getDay();
  const back = day === 0 ? -1 : day - 1;
  return addDays(isoOf(now), -back);
}

/** Show the Sunday card on Sunday and on Monday morning, until the week is planned. */
export function showWeekPrompt(d: AppData, now = new Date()): boolean {
  const day = now.getDay();
  const timeOk = day === 0 ? now.getHours() >= 9 : day === 1 && now.getHours() < 13;
  return timeOk && d.settings.weekPlannedFor !== weekToPlan(now);
}

export const weekDates = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

export interface ForYouIdea { key: string; icon: IconName; title: string; why: string; area: Task['area']; time?: string }

/** Ideas for one thing just for you this week, from what the app really knows. */
export function ideasForWeek(d: AppData): ForYouIdea[] {
  const out: ForYouIdea[] = [];
  const lb = lookBack(d);
  if (lb?.idea) out.push({ key: 'lookback', icon: 'Leaf', title: lb.idea.taskTitle, why: 'From your week with the pause', area: 'health', time: lb.idea.time });
  for (const p of placesToGo(d).slice(0, 2)) out.push({ key: `place-${p.id}`, icon: p.kind === 'park' ? 'Trees' : 'MapPin', title: `Go to ${p.name}`, why: p.line, area: 'personal' });
  for (const p of peopleToReach(d).slice(0, 2)) out.push({ key: `person-${p.id}`, icon: 'Message', title: p.name ? `See or call ${p.name}` : 'Call someone', why: p.line, area: 'personal' });
  const book = d.books.find((b) => !b.finishedAt);
  if (book) out.push({ key: 'book', icon: 'Book', title: `Read ${book.title} for 20 minutes`, why: 'The book you are on', area: 'personal' });
  out.push({ key: 'walk', icon: 'Walk', title: 'A long walk, no phone', why: 'Works anywhere', area: 'health' });
  return out.slice(0, 5);
}

// ---------- Free time ----------
export interface FreeGap { start: number; end: number; idea: FreeIdea }
export interface FreeIdea { icon: IconName; title: string; line: string }

const HOLD: Record<string, number> = { school: 0, habit: 20, meal: 45, task: 45, golden: 0 };

/** When the day ends for planning: your bedtime habit, else an hour after the digital sunset. */
function dayEndMinute(d: AppData, today: string): number {
  const sleep = d.habits.find((h) => !h.archived && isSleepHabit(h));
  if (sleep) {
    const learned = learnedHabitMinute(d, sleep.id, today);
    const m = learned !== null && learned >= 19 * 60 ? learned : habitMinute(sleep, d.settings.sunsetTime);
    if (m !== null) return m;
  }
  return Math.min(23 * 60 + 30, (parseHHMM(d.settings.sunsetTime) ?? 22 * 60) + 60);
}

/** Open stretches of an hour or more between now and the end of the day, each with one idea. */
export function freeGaps(d: AppData, now = new Date()): FreeGap[] {
  const today = isoOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const end = dayEndMinute(d, today);
  const busy = buildDay(d, now)
    .filter((i) => i.minute !== null && !i.done && (HOLD[i.kind] > 0 || i.end !== undefined))
    .map((i) => [i.minute!, i.end ?? i.minute! + HOLD[i.kind]] as const)
    .sort((a, b) => a[0] - b[0]);

  const gaps: { start: number; end: number }[] = [];
  let cursor = Math.ceil(Math.max(nowMin, 7 * 60) / 15) * 15;
  for (const [s, e] of busy) {
    if (s - cursor >= 60) gaps.push({ start: cursor, end: s });
    cursor = Math.max(cursor, e);
  }
  if (end - cursor >= 60) gaps.push({ start: cursor, end });

  const used = new Set<string>();
  return gaps.slice(0, 3).map((g) => ({ ...g, idea: ideaFor(d, now, g.start, used) }));
}

function ideaFor(d: AppData, now: Date, start: number, used: Set<string>): FreeIdea {
  const { sunsetMin } = lightLeft(d, now);
  const lightUntil = sunsetMin ?? 17 * 60;
  const daylight = start < lightUntil - 30 && start >= 7 * 60;
  const pick = (key: string, idea: FreeIdea) => (used.has(key) ? null : (used.add(key), idea));

  if (daylight) {
    for (const p of placesToGo(d).slice(0, 3)) {
      const got = pick(`place-${p.id}`, { icon: p.kind === 'park' ? 'Trees' : 'MapPin', title: `Go to ${p.name}`, line: p.line });
      if (got) return got;
    }
    const walk = pick('walk', { icon: 'Walk', title: 'A walk outside', line: sunsetMin !== null ? `Light until ${fmtMinute(sunsetMin)}` : 'Around the block and back' });
    if (walk) return walk;
  }
  const waiting = d.tasks.find((t) => !t.done && t.firstStep);
  if (waiting) {
    const got = pick(`step-${waiting.id}`, { icon: 'Shoe', title: `5 minutes: ${waiting.title}`, line: waiting.firstStep! });
    if (got) return got;
  }
  for (const p of peopleToReach(d).filter((x) => x.line !== 'Talked today').slice(0, 2)) {
    const got = pick(`person-${p.id}`, { icon: 'Message', title: `Call or message ${p.name}`, line: p.line });
    if (got) return got;
  }
  const book = d.books.find((b) => !b.finishedAt);
  if (book) {
    const got = pick('book', { icon: 'Book', title: `Read ${book.title}`, line: 'Twenty minutes on paper' });
    if (got) return got;
  }
  return pick('cook', { icon: 'ChefHat', title: 'Cook something slow', line: 'Away from the screen for a while' })
    ?? pick('stretch', { icon: 'Stretching', title: 'Stretch for ten minutes', line: 'Works anywhere' })
    ?? { icon: 'Leaf', title: 'Nothing at all', line: 'Free time is allowed to stay free' };
}

export const fmtLength = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
};

/** Round to the nearest quarter hour and keep it inside the day. */
export const snapMinute = (m: number): number => Math.max(0, Math.min(23 * 60 + 45, Math.round(m / 15) * 15));
