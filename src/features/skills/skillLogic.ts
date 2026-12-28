// Skills you're building, in tiny practice steps. A step is small enough to do
// in one short practice (5 to 20 minutes), away from the screen. The app only
// suggests steps for a few common skills it knows; for anything else it offers
// a plain first few steps you can rewrite. It never pretends to be a course.
import type { AppData, Skill, SkillStep } from '../../types';
import { lastNDays, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { featureOn } from '../../lib/features';

// ---------- Starter steps ----------

interface Starter { match: RegExp; steps: string[] }

const STARTERS: Starter[] = [
  {
    match: /guitar|ukulele|bass/i,
    steps: [
      'Tune it with a tuner',
      'Hold one easy chord (E minor) for a minute',
      'Learn a second chord (C or G)',
      'Switch between the two chords, slowly, ten times',
      'Strum down four times on each chord',
      'Add a third chord',
      'Play the three chords in a loop for five minutes',
      'Pick one easy song that uses them and play the first line',
    ],
  },
  {
    match: /piano|keyboard|keys/i,
    steps: [
      'Find middle C and play C to G with your right hand',
      'Play the same five notes with your left hand',
      'Play a C major chord with each hand',
      'Play C, F and G chords in a loop',
      'Learn the first line of one simple tune',
      'Play that line with both hands, slowly',
    ],
  },
  {
    match: /draw|sketch|paint|art/i,
    steps: [
      'Draw ten circles and ten straight lines, freehand',
      'Draw a cup from your kitchen, five minutes, no rubbing out',
      'Draw the same cup again and spot one thing that got better',
      'Shade a ball: one light side, one dark side',
      'Draw your hand, quick and messy',
      'Draw something outside, sitting on a bench',
    ],
  },
  {
    match: /cook|bake|kitchen/i,
    steps: [
      'Cook perfect scrambled eggs',
      'Chop one onion, slowly and safely',
      'Make a simple tomato sauce',
      'Cook rice or pasta without a timer app, just by tasting',
      'Cook one full meal you have never made',
      'Cook that meal again without the recipe',
    ],
  },
  {
    match: /run|jog|5k/i,
    steps: [
      'Walk ten minutes, run one minute, walk again',
      'Run one minute, walk two, three times',
      'Run two minutes, walk two, three times',
      'Run three minutes, walk one, four times',
      'Run five minutes without stopping',
      'Run ten minutes without stopping',
    ],
  },
  {
    match: /spanish|french|german|italian|japanese|portuguese|korean|chinese|arabic|dutch|polish|language/i,
    steps: [
      'Learn how to say hello, please and thank you, out loud',
      'Count to ten out loud',
      'Learn five words for things in your room and point at them',
      'Say three sentences about yourself',
      'Learn ten food words and use them at your next meal',
      'Write five lines about your day, on paper',
    ],
  },
  {
    match: /juggl/i,
    steps: [
      'Throw one ball from hand to hand, eye height, twenty times',
      'Two balls: throw, throw, catch, catch',
      'Two balls, ten times in a row',
      'Three balls: throw just two of them and stop',
      'Three balls: try three throws in a row',
    ],
  },
  {
    match: /push.?up|pull.?up|strength|fitness|stretch|yoga|flexib/i,
    steps: [
      'Do five easy reps against a wall or on your knees',
      'Do two sets of five, with a rest between',
      'Hold the hardest position for ten seconds',
      'Do three sets of five',
      'Try one rep of the harder version',
    ],
  },
  {
    match: /sing|voice/i,
    steps: [
      'Hum one note for as long as is comfortable',
      'Sing up five notes and back down',
      'Sing the first line of a song you love',
      'Record yourself once and listen back, kindly',
      'Sing the whole chorus',
    ],
  },
  {
    match: /knit|crochet|sew/i,
    steps: [
      'Get the yarn and the right needle or hook',
      'Learn the first stitch and make a row of ten',
      'Make three rows',
      'Learn the second stitch',
      'Make a small square',
    ],
  },
  {
    match: /photo|camera/i,
    steps: [
      'Take ten photos of one thing from different sides',
      'Take a photo with the subject off center',
      'Take three photos in the golden hour',
      'Take a photo of a stranger’s shop window or street',
      'Pick your one favorite photo of the week',
    ],
  },
  {
    match: /chess/i,
    steps: [
      'Set up the board from memory',
      'Learn how each piece moves, on a real board',
      'Play one game against someone, win or lose',
      'Learn one opening move and why',
      'Solve three puzzles from a book or paper',
    ],
  },
];

const GENERIC: string[] = [
  'Find one beginner guide: a book, a class or a person who knows',
  'Get what you need, borrow before you buy',
  'Try the very first basic for five minutes',
  'Do it again, a little slower and cleaner',
  'Learn the next basic',
  'Put the two together once',
];

/** Ready-made first steps for this skill, and whether they fit it or are general. */
export function starterSteps(name: string): { steps: string[]; fits: boolean } {
  const s = STARTERS.find((x) => x.match.test(name));
  return s ? { steps: s.steps, fits: true } : { steps: GENERIC, fits: false };
}

/** Quick picks for "What do you want to get better at?". */
export const SKILL_EXAMPLES = ['Guitar', 'Drawing', 'Cooking', 'Running', 'A language', 'Juggling'];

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
  if (!featureOn(data, 'life.skills')) return null;
  const k = skillToPractice(data, today);
  if (!k || skillStats(k, today).practicedToday) return null;
  const step = nextStep(k);
  return step ? { skill: k, step } : null;
}

/** A gentle line under the card, from what really happened. Never guilt. */
export function encouragement(k: Skill, today = todayISO()): string {
  const st = skillStats(k, today);
  if (st.total > 0 && st.done === st.total) return 'Every step done. Add the next few when you are ready.';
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

export const newSkill = (name: string, minutes: number, steps: string[], why?: string): Skill => ({
  id: uid(),
  name,
  why: why || undefined,
  minutes,
  steps: toSteps(steps),
  practice: [],
  createdAt: todayISO(),
});

