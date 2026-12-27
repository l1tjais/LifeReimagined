// The weekly school timetable: which classes are on a day, whether school is
// off, and when a subject comes up next (for homework).
import type { AppData, SchoolClass } from '../../types';
import { addDays, isoOf, parseHHMM, todayISO } from '../../lib/date';

export const SCHOOL_DAYS_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const CLASS_COLORS = ['accent', 'good', 'sand', 'bad'] as const;

const dayOf = (iso: string): number => new Date(iso + 'T12:00:00').getDay();
const startMin = (c: SchoolClass): number => parseHHMM(c.start) ?? 0;
const endMin = (c: SchoolClass): number => Math.max(parseHHMM(c.end) ?? 0, startMin(c) + 5);

export const sortClasses = (cs: SchoolClass[]): SchoolClass[] =>
  [...cs].sort((a, b) => a.start.localeCompare(b.start) || a.subject.localeCompare(b.subject));

/** The classes set for a weekday, in time order, whether or not school is off that day. */
export const classesForWeekday = (d: AppData, day: number): SchoolClass[] =>
  sortClasses(d.schoolClasses.filter((c) => c.day === day));

/** True on a day off you set, or during a break. */
export function isSchoolOff(d: AppData, iso: string): boolean {
  const off = d.settings.schoolOff;
  if (!off) return false;
  if (off.until && iso <= off.until) return true;
  return !!off.days?.includes(iso);
}

/** The classes you really have on a date: none on a day off or during a break. */
export const classesOn = (d: AppData, iso: string): SchoolClass[] =>
  isSchoolOff(d, iso) ? [] : classesForWeekday(d, dayOf(iso));

export interface SchoolDay {
  start: number; // minutes since midnight
  end: number;
  classes: SchoolClass[];
}

/** First class to last class on a date, or null when there is no school. */
export function schoolDay(d: AppData, iso: string): SchoolDay | null {
  const classes = classesOn(d, iso);
  if (!classes.length) return null;
  return {
    start: Math.min(...classes.map(startMin)),
    end: Math.max(...classes.map(endMin)),
    classes,
  };
}

/** The class going on right now and the one after it. */
export function nowAndNext(d: AppData, now = new Date()): { current?: SchoolClass; next?: SchoolClass } {
  const classes = classesOn(d, isoOf(now));
  const m = now.getHours() * 60 + now.getMinutes();
  return {
    current: classes.find((c) => startMin(c) <= m && m < endMin(c)),
    next: classes.find((c) => startMin(c) > m),
  };
}

/** One short line for the school block, e.g. "Now: Maths · Next: English at 10:15". */
export function schoolLine(d: AppData, now = new Date()): string {
  const day = schoolDay(d, isoOf(now));
  if (!day) return '';
  const m = now.getHours() * 60 + now.getMinutes();
  const { current, next } = nowAndNext(d, now);
  if (m < day.start) {
    const first = day.classes[0];
    return `${day.classes.length} class${day.classes.length === 1 ? '' : 'es'} · first: ${first.subject}${first.room ? ` in ${first.room}` : ''}`;
  }
  if (m >= day.end) return 'Done for today';
  const parts: string[] = [];
  if (current) parts.push(`Now: ${current.subject}${current.room ? ` (${current.room})` : ''}`);
  if (next) parts.push(`Next: ${next.subject} at ${next.start}`);
  return parts.join(' · ') || 'Break';
}

/** The next date (after today) that this subject is on, skipping days off. Looks up to five weeks ahead. */
export function nextClassDate(d: AppData, subject: string, from = todayISO()): string | null {
  const key = subject.trim().toLowerCase();
  for (let i = 1; i <= 35; i++) {
    const iso = addDays(from, i);
    if (classesOn(d, iso).some((c) => c.subject.trim().toLowerCase() === key)) return iso;
  }
  return null;
}

/** Subjects you've already typed, so adding the same class on another day is one tap. */
export function knownSubjects(d: AppData): { subject: string; color: string; room?: string; teacher?: string }[] {
  const seen = new Map<string, { subject: string; color: string; room?: string; teacher?: string }>();
  for (const c of d.schoolClasses) {
    const k = c.subject.trim().toLowerCase();
    if (!seen.has(k)) seen.set(k, { subject: c.subject, color: c.color, room: c.room, teacher: c.teacher });
  }
  return [...seen.values()].sort((a, b) => a.subject.localeCompare(b.subject));
}

/** A new subject gets a color that isn't used much yet. */
export function freshColor(d: AppData): string {
  const used = new Map<string, number>(CLASS_COLORS.map((c) => [c, 0]));
  for (const s of knownSubjects(d)) used.set(s.color, (used.get(s.color) ?? 0) + 1);
  return [...used.entries()].sort((a, b) => a[1] - b[1])[0][0];
}

/** Classes on the same day whose times overlap with this one. */
export function clashes(d: AppData, c: Pick<SchoolClass, 'id' | 'day' | 'start' | 'end'>, day = c.day): SchoolClass[] {
  const s = parseHHMM(c.start) ?? 0;
  const e = parseHHMM(c.end) ?? 0;
  return d.schoolClasses.filter((x) => x.id !== c.id && x.day === day && startMin(x) < e && s < endMin(x));
}
