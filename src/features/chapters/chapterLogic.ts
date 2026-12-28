// Chapters: a theme for about three months, like "Winter: get outside more".
// While a chapter is open, Today leans toward it: the things that fit it are
// pushed up in "Do this now", and its small steps are offered once a day.
// When the three months are up, Today offers a short look back: the numbers
// from the chapter next to the same stretch before it, how it felt, and what
// you keep. Nothing is lost when a chapter ends; past chapters stay listed.
import type { AppData, Chapter, ChapterLean } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, isoOf, todayISO } from '../../lib/date';
import { openFold } from '../../ui/Fold';

export const CHAPTER_FOLD = 'life-g-chapter';

export interface LeanInfo {
  id: ChapterLean;
  name: string; // "Get outside more"
  icon: IconName;
  tone: string;
  steps: string[]; // small things to pick from when starting
}

export const LEANS: LeanInfo[] = [
  { id: 'outside', name: 'Get outside more', icon: 'Trees', tone: 'var(--good)', steps: ['A walk after school or work', 'Lunch outside', 'One new place a week', 'Out before 10 on weekends'] },
  { id: 'move', name: 'Move more', icon: 'Shoe', tone: 'var(--ring-habits)', steps: ['Ten minutes of stretching', 'Sport twice a week', 'Take the stairs', 'Walk or cycle instead of the bus'] },
  { id: 'sleep', name: 'Sleep better', icon: 'Bed', tone: '#8b6cf0', steps: ['Phone out of the bedroom', 'In bed by 23:00', 'Daylight in the first hour', 'Same wake-up time every day'] },
  { id: 'screens', name: 'Less screen time', icon: 'Phone', tone: 'var(--accent)', steps: ['No phone for the first hour', 'Games only after something real', 'One evening a week offline', 'Phone in another room while working'] },
  { id: 'people', name: 'See people more', icon: 'Message', tone: 'var(--sand)', steps: ['Message one friend a week', 'Plan one thing with someone each weekend', 'Say yes to one invite', 'Call family on Sundays'] },
  { id: 'money', name: 'Spend less, save more', icon: 'Wallet', tone: 'var(--ring-money)', steps: ['Wait a day before buying', 'Cook instead of ordering', 'Put money aside on payday', 'One no-spend day a week'] },
  { id: 'calm', name: 'Feel calmer', icon: 'Leaf', tone: 'var(--good)', steps: ['Five quiet minutes a day', 'Write one line in the evening', 'A slow walk without headphones', 'Tidy for ten minutes'] },
  { id: 'learn', name: 'Learn a skill', icon: 'Book', tone: 'var(--sand)', steps: ['Practise 20 minutes a day', 'One lesson a week', 'Read a chapter before bed', 'Make one small thing a week'] },
  { id: 'own', name: 'My own theme', icon: 'Sparkles', tone: 'var(--accent)', steps: [] },
];

export const leanInfo = (id: ChapterLean): LeanInfo => LEANS.find((l) => l.id === id) ?? LEANS[LEANS.length - 1];

/** Winter, Spring, Summer or Autumn for a day. */
export function seasonOf(iso: string): string {
  const m = Number(iso.slice(5, 7));
  if (m === 12 || m <= 2) return 'Winter';
  if (m <= 5) return 'Spring';
  if (m <= 8) return 'Summer';
  return 'Autumn';
}

/** The title a new chapter starts with: "Winter: get outside more". */
export const defaultTitle = (lean: ChapterLean, start = todayISO()): string =>
  lean === 'own' ? `${seasonOf(start)}: ` : `${seasonOf(start)}: ${leanInfo(lean).name.charAt(0).toLowerCase()}${leanInfo(lean).name.slice(1)}`;

/** The last day of a chapter that starts on `start` and runs `months` months. */
export function chapterEnd(start: string, months = 3): string {
  const d = new Date(start + 'T12:00:00');
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  // Keep the day of the month where it exists (31 Jan + 1 month → 28/29 Feb).
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).getDate();
  d.setDate(Math.min(day, last));
  return addDays(isoOf(d), -1);
}

export const daysBetween = (a: string, b: string): number =>
  Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86_400_000);

/** The chapter that's open (not closed yet), even when its three months are over. */
export const openChapter = (d: AppData): Chapter | null =>
  (d.chapters ?? []).find((c) => !c.closedOn) ?? null;

/** The chapter that's open and still running today. */
export function currentChapter(d: AppData, today = todayISO()): Chapter | null {
  const c = openChapter(d);
  return c && c.start <= today && today <= c.end ? c : null;
}

/** An open chapter whose time is up, waiting for its look back. */
export function endedChapter(d: AppData, today = todayISO()): Chapter | null {
  const c = openChapter(d);
  return c && today > c.end ? c : null;
}

/** "week 3 of 13" */
export function chapterWeek(c: Chapter, today = todayISO()): { week: number; weeks: number; daysLeft: number } {
  const total = daysBetween(c.start, c.end) + 1;
  const into = Math.min(total - 1, Math.max(0, daysBetween(c.start, today)));
  return { week: Math.floor(into / 7) + 1, weeks: Math.ceil(total / 7), daysLeft: Math.max(0, daysBetween(today, c.end)) };
}

/** "Winter chapter": the first word of the title when it's a season, else just "Your chapter". */
export function chapterName(c: Chapter): string {
  const first = c.title.split(':')[0].trim();
  return /^(winter|spring|summer|autumn|fall)$/i.test(first) ? `${first} chapter` : 'Your chapter';
}

/** The small step to offer today: the first one not done today, turning over day by day. */
export function stepForToday(c: Chapter, today = todayISO()): string | null {
  if (!c.steps.length || c.done?.[today]) return null;
  const n = Math.max(0, daysBetween(c.start, today));
  return c.steps[n % c.steps.length];
}

// ---------- Leaning Today toward the chapter ----------

/** How much a "Do this now" suggestion is pushed up while a chapter is open. */
export function chapterBoost(d: AppData, key: string, lean: ChapterLean): number {
  const habit = key.startsWith('habit-') ? d.habits.find((h) => `habit-${h.id}` === key) : undefined;
  switch (lean) {
    case 'outside':
      return ['walk', 'free-out', 'outside-goal', 'pause-outing'].includes(key) ? 16 : 0;
    case 'move':
      if (habit?.kind === 'movement') return 16;
      return key === 'walk' || key === 'free-out' ? 8 : 0;
    case 'sleep':
      if (habit?.kind === 'sleep') return 14;
      return key === 'winddown' || key === 'winddown-early' ? 16 : 0;
    case 'screens':
      if (key === 'heads-up' || key === 'lift' || key === 'pause-rest') return 14;
      return key === 'walk' || key === 'free-out' || key === 'focus' ? 6 : 0;
    case 'people':
      return key === 'chapter-people' ? 12 : 0;
    case 'money':
      return key === 'spend' || key.startsWith('bill-') ? 14 : 0;
    case 'calm':
      return key === 'lift' || key === 'winddown' || key === 'winddown-early' || key === 'pause-rest' ? 12 : 0;
    case 'learn':
      return key === 'focus' || key.startsWith('task-') ? 8 : 0;
    default:
      return 0;
  }
}

// ---------- The look back ----------

export interface ChapterStat {
  label: string;
  during: string;
  before: string | null; // the same stretch before the chapter, or null when there's nothing to compare
  /** true when the change went the way the chapter wanted, false when not, null when unclear. */
  better: boolean | null;
}

const sumIn = <T extends { date: string }>(list: T[], from: string, to: string, f: (x: T) => number) =>
  list.filter((x) => x.date >= from && x.date <= to).reduce((s, x) => s + f(x), 0);
const daysIn = <T extends { date: string }>(list: T[], from: string, to: string) =>
  new Set(list.filter((x) => x.date >= from && x.date <= to).map((x) => x.date)).size;
const avgIn = <T extends { date: string }>(list: T[], from: string, to: string, f: (x: T) => number): number | null => {
  const xs = list.filter((x) => x.date >= from && x.date <= to);
  return xs.length ? xs.reduce((s, x) => s + f(x), 0) / xs.length : null;
};
const one = (n: number) => (Math.round(n * 10) / 10).toString();
const hm = (min: number) => (min >= 90 ? `${one(min / 60)} h` : `${Math.round(min)} min`);

/** The numbers from a chapter, next to the same number of days just before it. */
export function chapterStats(d: AppData, c: Chapter, today = todayISO()): ChapterStat[] {
  const to = c.closedOn && c.closedOn < c.end ? c.closedOn : today < c.end ? today : c.end;
  const days = Math.max(1, daysBetween(c.start, to) + 1);
  const weeks = days / 7;
  const bFrom = addDays(c.start, -days);
  const bTo = addDays(c.start, -1);
  const out: ChapterStat[] = [];
  const cmp = (label: string, during: number | null, before: number | null, fmt: (n: number) => string, higherIsBetter: boolean, minBefore = 0) => {
    if (during === null) return;
    const hasBefore = before !== null && before > minBefore;
    out.push({
      label,
      during: fmt(during),
      before: hasBefore ? fmt(before!) : null,
      better: hasBefore && Math.abs(during - before!) > 0.05 * Math.max(Math.abs(before!), 1) ? (during > before!) === higherIsBetter : null,
    });
  };
  const hadOutdoor = d.outdoor.some((o) => o.date < c.start);
  const outside = () => cmp('Time outside a week', sumIn(d.outdoor, c.start, to, (o) => o.minutes) / weeks,
    hadOutdoor ? sumIn(d.outdoor, bFrom, bTo, (o) => o.minutes) / weeks : null, hm, true);

  switch (c.lean) {
    case 'outside':
      outside();
      cmp('Days you went out', daysIn(d.outdoor, c.start, to), hadOutdoor ? daysIn(d.outdoor, bFrom, bTo) : null, (n) => `${Math.round(n)} of ${days}`, true);
      break;
    case 'move': {
      const moving = new Set(d.habits.filter((h) => h.kind === 'movement').map((h) => h.id));
      const checks = d.checks.filter((x) => moving.has(x.habitId));
      if (moving.size) cmp('Movement habits a week', checks.filter((x) => x.date >= c.start && x.date <= to).length / weeks, checks.filter((x) => x.date >= bFrom && x.date <= bTo).length / weeks, one, true);
      const sport = d.outdoor.filter((o) => o.kind === 'sport' || o.kind === 'walk');
      cmp('Walks and sport a week', sumIn(sport, c.start, to, (o) => o.minutes) / weeks, hadOutdoor ? sumIn(sport, bFrom, bTo, (o) => o.minutes) / weeks : null, hm, true);
      break;
    }
    case 'sleep':
      cmp('Sleep a night', avgIn(d.sleepLogs, c.start, to, (s) => s.minutes / 60), avgIn(d.sleepLogs, bFrom, bTo, (s) => s.minutes / 60), (n) => `${one(n)} h`, true);
      break;
    case 'screens':
      cmp('Screen time a day', avgIn(d.screenLogs, c.start, to, (s) => s.hours), avgIn(d.screenLogs, bFrom, bTo, (s) => s.hours), (n) => `${one(n)} h`, false);
      cmp('Pauses where you chose your life', d.appPauses.filter((p) => p.date >= c.start && p.date <= to && p.need !== 'play' && p.need !== 'skip').length,
        d.appPauses.some((p) => p.date < c.start) ? d.appPauses.filter((p) => p.date >= bFrom && p.date <= bTo && p.need !== 'play' && p.need !== 'skip').length : null, (n) => `${Math.round(n)}`, true);
      break;
    case 'people': {
      const seen = d.people.filter((p) => p.lastMet && p.lastMet >= c.start && p.lastMet <= to).length;
      if (d.people.length) out.push({ label: 'People you saw in person', during: `${seen} of ${d.people.length}`, before: null, better: null });
      // Calls and texts from the phone count as people time too (only when that's switched on).
      const talks = d.people.flatMap((p) => p.talks ?? []).filter((t) => t.date >= c.start && t.date <= to);
      if (talks.length) {
        const min = talks.reduce((n, t) => n + t.callMin, 0);
        const texts = talks.reduce((n, t) => n + t.texts, 0);
        out.push({ label: 'Calls and texts with your people', during: `${hm(min)} · ${texts} text${texts === 1 ? '' : 's'}`, before: null, better: null });
      }
      outside();
      break;
    }
    case 'money': {
      const spent = (from: string, upto: string) => sumIn(d.transactions.filter((x) => x.amountCents < 0), from, upto, (x) => -x.amountCents) / 100 / weeks;
      const cur = d.profile.currency || 'EUR';
      const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
      cmp('Spent a week', spent(c.start, to), d.transactions.some((x) => x.date < c.start) ? spent(bFrom, bTo) : null, fmt, false);
      break;
    }
    case 'calm':
      cmp('Mood on average', avgIn(d.moods, c.start, to, (m) => m.level), avgIn(d.moods, bFrom, bTo, (m) => m.level), (n) => `${one(n)} of 5`, true);
      break;
    case 'learn':
      cmp('Focus time a week', sumIn(d.focusSessions, c.start, to, (f) => f.minutes) / weeks, d.focusSessions.some((f) => f.date < c.start) ? sumIn(d.focusSessions, bFrom, bTo, (f) => f.minutes) / weeks : null, hm, true);
      break;
    default:
      break;
  }
  if (c.lean !== 'calm') cmp('How your days felt', avgIn(d.ratings, c.start, to, (r) => r.rating), avgIn(d.ratings, bFrom, bTo, (r) => r.rating), (n) => `${one(n)} of 5`, true);
  return out;
}

/** Days you did one of the chapter's small things, out of the days it has run. */
export function stepDays(c: Chapter, today = todayISO()): { done: number; days: number } {
  const to = c.closedOn && c.closedOn < c.end ? c.closedOn : today < c.end ? today : c.end;
  const days = Math.max(1, daysBetween(c.start, to) + 1);
  const done = Object.keys(c.done ?? {}).filter((k) => k >= c.start && k <= to).length;
  return { done, days };
}

// ---------- Opening it from elsewhere ----------

const LOOK_BACK_EVENT = 'lr:chapter-look-back';
let pendingLookBack = false;
/** Asks the chapter card to open its look back as soon as it's on screen. */
export const takeLookBackRequest = (): boolean => { const v = pendingLookBack; pendingLookBack = false; return v; };
export const LOOK_BACK_EVENT_NAME = LOOK_BACK_EVENT;

/** Opens Life with the chapter unfolded; with lookBack, the look back opens too. */
export function openChapterCard(navigate: () => void, lookBack = false): void {
  pendingLookBack = lookBack;
  openFold(CHAPTER_FOLD);
  navigate();
  if (lookBack) window.setTimeout(() => window.dispatchEvent(new CustomEvent(LOOK_BACK_EVENT)), 200);
}

/** "Dec 28", with the year when it isn't this year. */
export function chapterDate(iso: string, today = todayISO()): string {
  const d = new Date(iso + 'T12:00:00');
  const s = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return iso.slice(0, 4) === today.slice(0, 4) ? s : `${s} ${iso.slice(0, 4)}`;
}
