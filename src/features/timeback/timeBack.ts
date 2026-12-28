// "Time you got back": how much less time went to screens this week than the
// week before, and the real things that filled it. Only reads what is already
// saved; nothing new is stored. Words over scores, no guilt when a week is
// heavier.
import type { AppData } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, todayISO } from '../../lib/date';
import { featureOn, type FeatureId } from '../../lib/features';

export interface InsteadItem {
  key: string;
  icon: IconName;
  text: string;
  detail?: string;
}

export interface TimeBack {
  /** 'this' = Monday to yesterday of this week. 'last' = all of last week (shown on Mondays). */
  week: 'this' | 'last';
  /** Days with a screen number in the week being looked at. */
  days: number;
  /** Hours a day on screens in the week being looked at. Null when nothing is logged. */
  avg: number | null;
  /** Hours a day it's compared with. Null when there's nothing to compare with. */
  refAvg: number | null;
  /** What the comparison is: the same days last week, or the number from when you started. */
  ref: 'week' | 'start' | null;
  /** Minutes got back (positive) or extra (negative) over those days, rounded to 10. Null without a comparison. */
  minutes: number | null;
  /** What you did instead, in the same week, the most meaningful first. */
  instead: InsteadItem[];
}

/** The Monday of the week `iso` sits in. */
export const mondayOf = (iso: string): string => {
  const day = new Date(iso + 'T12:00:00').getDay(); // 0 Sunday … 6 Saturday
  return addDays(iso, -((day + 6) % 7));
};

const range = (from: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(from, i));

const avgOf = (xs: number[]): number | null => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** 130 → "2h 10m", 45 → "45m", 120 → "2h". */
export const hoursAndMinutes = (minutes: number): string => {
  const m = Math.round(Math.abs(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
};

const andList = (names: string[]): string => {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const OUT_KIND: Record<string, [string, string]> = {
  walk: ['walk', 'walks'], errand: ['errand', 'errands'], nature: ['time in nature', 'times in nature'], sport: ['sport', 'sports'],
};

/** The real things from these days, as short lines. Parts you switched off are left out. */
export function insteadOf(data: AppData, days: string[]): InsteadItem[] {
  const inDays = new Set(days);
  const has = (d?: string) => !!d && inDays.has(d);
  const on = (id: FeatureId) => featureOn(data, id);
  const out: InsteadItem[] = [];

  if (on('life.outside')) {
    const walks = data.outdoor.filter((o) => has(o.date));
    const mins = walks.reduce((s, o) => s + o.minutes, 0);
    if (mins > 0) {
      const counts = new Map<string, number>();
      for (const w of walks) counts.set(w.kind, (counts.get(w.kind) ?? 0) + 1);
      const detail = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `${n} ${(OUT_KIND[k] ?? [k, k])[n === 1 ? 0 : 1]}`)
        .join(', ');
      out.push({ key: 'outside', icon: 'Trees', text: `${hoursAndMinutes(mins)} outside`, detail });
    }
    // Places: your saved spots visited these days, and daily outings you went on.
    const names: string[] = [];
    for (const p of data.places) if (has(p.lastVisit)) names.push(p.name);
    for (const o of data.outings) {
      if (!o.done || !has(o.date)) continue;
      const name = (o.placeId && data.places.find((p) => p.id === o.placeId)?.name) || o.title;
      if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    }
    if (names.length) {
      const shown = names.slice(0, 3);
      const more = names.length - shown.length;
      out.push({ key: 'places', icon: 'MapPin', text: `Went to ${andList(more ? [...shown, plural(more, 'other place')] : shown)}` });
    }
  }

  if (on('life.people')) {
    const met = data.people.filter((p) => has(p.lastMet)).map((p) => p.name);
    const talked = data.people.filter((p) => !has(p.lastMet) && has(p.lastContact)).map((p) => p.name);
    if (met.length) out.push({ key: 'met', icon: 'User', text: `Saw ${andList(met.slice(0, 3))}${met.length > 3 ? ` and ${plural(met.length - 3, 'other')}` : ''}` });
    if (talked.length) out.push({ key: 'talked', icon: 'Message', text: `Got in touch with ${andList(talked.slice(0, 3))}${talked.length > 3 ? ` and ${plural(talked.length - 3, 'other')}` : ''}` });
  }

  {
    const sessions = data.focusSessions.filter((f) => has(f.date));
    const sum = (k: string) => sessions.filter((f) => f.kind === k).reduce((s, f) => s + f.minutes, 0);
    const read = sum('read');
    const move = sum('move');
    const deep = sum('deep');
    if (read > 0 && (on('focus.timer') || on('focus.reading'))) out.push({ key: 'read', icon: 'Book', text: `Read for ${hoursAndMinutes(read)}` });
    if (move > 0 && on('focus.timer')) out.push({ key: 'move', icon: 'Stretching', text: `Moved for ${hoursAndMinutes(move)}` });
    if (deep > 0 && on('focus.timer')) out.push({ key: 'deep', icon: 'Bolt', text: `${hoursAndMinutes(deep)} of focused work` });
  }

  {
    // The pause before games and apps: times you picked something real.
    const real = data.appPauses.filter((p) => has(p.date) && p.helped && p.helped !== 'noted');
    if (real.length) out.push({ key: 'pause', icon: 'Leaf', text: `Picked something real ${timesWord(real.length)} when the pause asked` });
  }

  if (on('health.habits')) {
    const done = data.checks.filter((c) => has(c.date)).length;
    if (done) out.push({ key: 'habits', icon: 'Check', text: `Ticked off ${plural(done, 'habit')}` });
  }

  {
    const finished = data.books.filter((b) => has(b.finishedAt)).map((b) => b.title);
    if (finished.length && on('focus.reading')) out.push({ key: 'book', icon: 'Book', text: `Finished ${andList(finished.map((t) => `“${t}”`))}` });
  }

  return out;
}

/** Works out the week's time back. `today` is only there for tests. */
export function timeBack(data: AppData, today: string = todayISO()): TimeBack {
  const monday = mondayOf(today);
  // Today isn't over, so it isn't compared. On Monday that leaves nothing yet, so look at last week instead.
  const sofar = range(monday, Math.round((new Date(today + 'T12:00:00').getTime() - new Date(monday + 'T12:00:00').getTime()) / 86_400_000));
  const week: TimeBack['week'] = sofar.length ? 'this' : 'last';
  const days = week === 'this' ? sofar : range(addDays(monday, -7), 7);
  const before = days.map((d) => addDays(d, -7));

  const hours = new Map(data.screenLogs.map((s) => [s.date, s.hours]));
  const known = (ds: string[]) => ds.map((d) => hours.get(d)).filter((h): h is number => typeof h === 'number');
  const now = known(days);
  let avg = avgOf(now);
  let counted = now.length;

  // Best: the same weekdays the week before, day by day (weekends and weekdays differ).
  // Then that whole week, if a few days of it are known. Then the number from when you started.
  let refAvg: number | null = null;
  let ref: TimeBack['ref'] = null;
  const pairs = days
    .map((d, i) => [hours.get(d), hours.get(before[i])] as const)
    .filter((p): p is readonly [number, number] => typeof p[0] === 'number' && typeof p[1] === 'number');
  const lastWeek = known(range(mondayOf(before[0]), 7));
  if (pairs.length >= 2) {
    avg = avgOf(pairs.map((p) => p[0]));
    refAvg = avgOf(pairs.map((p) => p[1]));
    counted = pairs.length;
    ref = 'week';
  } else if (lastWeek.length >= 3) {
    refAvg = avgOf(lastWeek);
    ref = 'week';
  } else if (typeof data.baseline?.screenHours === 'number') {
    refAvg = data.baseline.screenHours;
    ref = 'start';
  }

  const minutes = avg !== null && refAvg !== null ? Math.round(((refAvg - avg) * counted * 60) / 10) * 10 : null;

  // What you did instead includes today, since it already happened.
  const insteadDays = week === 'this' ? [...days, today] : days;

  return { week, days: counted, avg, refAvg, ref, minutes, instead: insteadOf(data, insteadDays) };
}

/** A gentle way to picture the time: per day, or as something real. */
export function perDayLine(tb: TimeBack): string | null {
  if (tb.minutes === null || tb.minutes <= 0 || !tb.days) return null;
  const perDay = Math.round(tb.minutes / tb.days / 5) * 5;
  if (perDay < 5) return null;
  return `That's about ${hoursAndMinutes(perDay)} a day, enough for ${perDay >= 60 ? 'a long walk or a film with someone' : perDay >= 30 ? 'a proper walk' : 'a short walk'}.`;
}
