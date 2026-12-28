// People: "last seen" and "last talked", who is due for a gentle nudge, and
// people time (meetups, plus calls and texts from the phone when that's on).
import type { AppData, Person, TalkDay } from '../../types';
import { addDays, todayISO } from '../../lib/date';
import { featureOn } from '../../lib/features';
import { quietAtMinute } from '../quiet/quietLogic';

export const EVERY_OPTIONS: { days: number; label: string }[] = [
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
  { days: 60, label: 'Every 2 months' },
  { days: 90, label: 'Every 3 months' },
];

/** Days until a nudge for this person. */
export const everyDays = (p: Pick<Person, 'cadence' | 'everyDays'>): number =>
  p.everyDays && p.everyDays > 0 ? p.everyDays : p.cadence === 'weekly' ? 7 : 30;

export const everyLabel = (p: Pick<Person, 'cadence' | 'everyDays'>): string => {
  const d = everyDays(p);
  return EVERY_OPTIONS.find((o) => o.days === d)?.label.toLowerCase() ?? `every ${d} days`;
};

/** The old weekly/monthly field, kept in step so older code and versions still read it. */
export const cadenceFor = (days: number): Person['cadence'] => (days <= 10 ? 'weekly' : 'monthly');

export const daysBetween = (iso: string | undefined, today = todayISO()): number | null =>
  iso ? Math.round((new Date(today + 'T12:00:00').getTime() - new Date(iso + 'T12:00:00').getTime()) / 86400000) : null;

/** "today", "yesterday", "5 days ago", "3 weeks ago", "2 months ago". */
export function agoWords(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

/** "a day", "9 days", "3 weeks", "2 months" — for "it's been …". */
export function spanWords(days: number): string {
  if (days <= 1) return 'a day';
  if (days < 14) return `${days} days`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30)} months`;
}

/**
 * The person most overdue, if anyone is. For people you meet up with, "last seen
 * in person" counts; for calls and messages, the last time you were in touch.
 */
export function personToMiss(
  data: AppData, skipIds: string[] = [], today = todayISO(),
): { person: Person; days: number; seen: boolean } | null {
  if (!featureOn(data, 'life.people')) return null; // switched off in Settings > What you use
  const due = data.people
    .filter((p) => !skipIds.includes(p.id) && p.nudge !== false)
    .map((p) => {
      const seen = p.contact === 'meet' && !!p.lastMet;
      const since = daysBetween(p.contact === 'meet' ? p.lastMet ?? p.lastContact : p.lastContact, today);
      return { person: p, seen, days: since ?? 0, over: since === null ? -1 : since - everyDays(p) };
    })
    .filter((x) => x.over >= 0)
    .sort((a, b) => b.over - a.over);
  return due[0] ? { person: due[0].person, days: due[0].days, seen: due[0].seen } : null;
}

/** The gentle line for a due person: what happened last, and one small ask. */
export function nudgeWords(person: Person, days: number, seen: boolean): { line: string; ask: string } {
  const line = seen
    ? `You last saw ${person.name} ${agoWords(days)}.`
    : `It's been ${spanWords(days)} since you and ${person.name} were in touch.`;
  const ask = person.contact === 'call' ? 'A quick call?' : person.contact === 'text' ? 'A quick message?' : 'Time to meet up?';
  return { line, ask };
}

/** The phone nudge: one at a time, at most every three days, never in a phone-free time. */
export const NUDGE_GAP_DAYS = 3;
const NUDGE_MINUTES = [18 * 60, 17 * 60, 12 * 60 + 30];

export function nudgesOn(data: AppData): boolean {
  return data.settings.people?.nudges !== false && featureOn(data, 'life.people');
}

export function nextPeopleNudge(
  data: AppData, now = new Date(), lastNudgeDay: string | null = null,
): { at: Date; day: string; person: Person; title: string; body: string } | null {
  if (!nudgesOn(data)) return null;
  const today = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const earliest = lastNudgeDay ? addDays(lastNudgeDay, NUDGE_GAP_DAYS) : today;
  // Look a few days ahead: who will be due then, and at which calm minute.
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i);
    if (day < earliest) continue;
    const due = personToMiss(data, [], day);
    if (!due) continue;
    const minute = NUDGE_MINUTES.find((m) => !quietAtMinute(data, m) && (i > 0 || m > nowMin + 5));
    if (minute === undefined) continue;
    const at = new Date(day + 'T12:00:00');
    at.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
    const { line, ask } = nudgeWords(due.person, due.days, due.seen);
    return { at, day, person: due.person, title: 'Someone you miss', body: `${line} ${ask}` };
  }
  return null;
}

// ---------- People time ----------

const inRange = (iso: string | undefined, from: string, to: string) => !!iso && iso >= from && iso <= to;

export interface PeopleWeek {
  seen: number; // people you saw in person
  talked: number; // people you were in touch with (any way)
  callMin: number;
  calls: number;
  texts: number;
}

/** People time over the last 7 days, today included. */
export function peopleWeek(data: AppData, today = todayISO()): PeopleWeek {
  const from = addDays(today, -6);
  let callMin = 0;
  let calls = 0;
  let texts = 0;
  for (const p of data.people) {
    for (const t of p.talks ?? []) {
      if (!inRange(t.date, from, today)) continue;
      callMin += t.callMin;
      calls += t.calls;
      texts += t.texts;
    }
  }
  return {
    seen: data.people.filter((p) => inRange(p.lastMet, from, today)).length,
    talked: data.people.filter((p) => inRange(p.lastContact, from, today) || inRange(p.lastMet, from, today)).length,
    callMin, calls, texts,
  };
}

/** Calls and texts with one person over the last 7 days. */
export function personWeek(p: Person, today = todayISO()): { callMin: number; calls: number; texts: number } {
  const from = addDays(today, -6);
  return (p.talks ?? []).filter((t) => inRange(t.date, from, today))
    .reduce((s, t) => ({ callMin: s.callMin + t.callMin, calls: s.calls + t.calls, texts: s.texts + t.texts }), { callMin: 0, calls: 0, texts: 0 });
}

export const minutesWords = (min: number): string => {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** "25 min on calls · 12 texts", or '' when there's nothing. */
export function talkWords(w: { callMin: number; calls: number; texts: number }): string {
  const parts: string[] = [];
  if (w.calls) parts.push(`${minutesWords(Math.max(1, w.callMin))} on ${w.calls === 1 ? 'a call' : 'calls'}`);
  if (w.texts) parts.push(`${w.texts} text${w.texts === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

export const KEEP_TALK_DAYS = 183;

/** Add counted calls and texts to a person, newest date also moving "last talked". */
export function addTalks(p: Person, rows: TalkDay[], today = todayISO()): void {
  if (!rows.length) return;
  const talks = (p.talks ?? []).slice();
  for (const r of rows) {
    const t = talks.find((x) => x.date === r.date);
    if (t) { t.callMin += r.callMin; t.calls += r.calls; t.texts += r.texts; }
    else talks.push({ ...r });
  }
  const keepFrom = addDays(today, -KEEP_TALK_DAYS);
  p.talks = talks.filter((t) => t.date >= keepFrom).sort((a, b) => a.date.localeCompare(b.date));
  const newest = rows.reduce((m, r) => (r.date > m ? r.date : m), '');
  if (newest && newest <= today && (!p.lastContact || newest > p.lastContact)) p.lastContact = newest;
}

/** Numbers match when their last 9 digits do (so +44 7700… and 07700… are the same phone). */
export function phoneKey(n: string): string {
  const digits = n.replace(/\D/g, '');
  return digits.length > 9 ? digits.slice(-9) : digits;
}

export function cleanPhone(n: string): string {
  return n.replace(/[^\d+]/g, '').slice(0, 20);
}
