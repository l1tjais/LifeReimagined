// More of what the app learns about you, on top of learn.ts:
//  D  which suggestions you take and which you always skip
//  C  what comes right before the pull (place, mood, after school)
//  E  what helped the last times you felt low
//  G  an energy forecast for today, and (21) your best hours for hard things
//  B  small 7-day experiments and what they showed
//  I  more of what you enjoyed
//  J  you then and now, once a month
// Same rules as learn.ts: only from what you logged, with the numbers shown,
// and nothing leaves the device.
import type { AboutYou, AppData, AppPauseEntry, ContextMode, Experiment, ExperimentResult } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, lastNDays, parseHHMM, todayISO } from '../../lib/date';
import { fmtMinute } from '../../lib/dayplan';
import { schoolDay } from '../plans/schoolLogic';
import { dayScore, learningOn } from './learn';

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
const r1 = (x: number) => Math.round(x * 10) / 10;
const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

// ---------- D: suggestions you take and skip ----------

/** Groups Today's suggestions so one task or bill doesn't count apart from the rest. */
export function tileFamily(key: string): string {
  if (key.startsWith('task-')) return 'task';
  if (key.startsWith('bill-')) return 'bill';
  if (key.startsWith('slip-')) return 'slip';
  if (key.startsWith('ask-')) return 'ask';
  if (key.startsWith('exp-')) return 'exp';
  return key;
}

/** Records that you took (tapped the button) or skipped ("Something else") a suggestion. */
export function countTile(a: AboutYou, key: string, took: boolean): void {
  const fam = tileFamily(key);
  const tiles = (a.tiles ??= {});
  const cur = tiles[fam] ?? { took: 0, skipped: 0 };
  if (took) cur.took += 1; else cur.skipped += 1;
  // Old habits fade: halve both once there's plenty, so a change in you shows up.
  if (cur.took + cur.skipped > 40) { cur.took = Math.round(cur.took / 2); cur.skipped = Math.round(cur.skipped / 2); }
  tiles[fam] = cur;
}

/**
 * How much to move a suggestion up or down from what you did with it before.
 * Things you skip almost every time sink; things you usually take rise a little.
 * Never enough to hide something that's due right now.
 */
export function tileNudge(d: AppData, key: string): number {
  if (!learningOn(d) || d.about?.dismissed?.includes('tiles')) return 0;
  const t = d.about?.tiles?.[tileFamily(key)];
  if (!t || t.took + t.skipped < 4) return 0;
  const rate = t.took / (t.took + t.skipped);
  if (rate < 0.15) return -18;
  if (rate < 0.3) return -9;
  if (rate > 0.6) return 6;
  return 0;
}

const TILE_NAMES: Record<string, string> = {
  walk: 'walks', water: 'water reminders', focus: 'focus blocks', plan: 'looking over your day', task: 'your tasks',
  dinner: 'starting dinner', shopping: 'shopping reminders', spend: 'money tips', 'free-out': 'going somewhere you like',
  'heads-up': 'heads-ups', lift: 'your lifts', winddown: 'winding down', ask: 'questions about you', slip: 'habit fixes', bill: 'bills',
};

/** What you usually take and usually skip, for About you. */
export function tileHabits(d: AppData): { take: string[]; skip: string[] } {
  const take: string[] = [];
  const skip: string[] = [];
  for (const [fam, t] of Object.entries(d.about?.tiles ?? {})) {
    const name = TILE_NAMES[fam] ?? (fam.startsWith('habit-') ? d.habits.find((h) => `habit-${h.id}` === fam)?.name : undefined);
    if (!name || t.took + t.skipped < 4) continue;
    const rate = t.took / (t.took + t.skipped);
    if (rate > 0.6) take.push(name);
    else if (rate < 0.3) skip.push(name);
  }
  return { take, skip };
}

// ---------- C: what comes before the pull ----------

/** What was going on when a pause came up. Stored on the pause, so it can be learned from later. */
export function pauseContext(d: AppData, now = new Date()): Pick<AppPauseEntry, 'place' | 'mood' | 'afterSchool'> {
  const t = todayISO();
  const nowMin = minuteOf(now);
  const mood = d.moods.filter((m) => m.date === t).map((m) => ({ m, at: parseHHMM(m.at) }))
    .filter((x) => x.at !== null && x.at <= nowMin && nowMin - x.at <= 180)
    .sort((a, b) => b.at! - a.at!)[0]?.m.level;
  const school = schoolDay(d, t);
  const afterSchool = !!school && nowMin >= school.end && nowMin - school.end <= 120;
  return { place: d.settings.contextMode, mood, afterSchool: afterSchool || undefined };
}

export interface Trigger { id: 'afterSchool' | 'lowMood' | 'home' | 'weekend'; label: string; share: number; n: number; of: number }

const PLACE_WORD: Record<ContextMode, string> = { home: 'at home', work: 'at work or school', commute: 'on the way somewhere', outdoors: 'out' };

/** What usually comes before the pull, from the last 30 days of pauses. Only clear ones (half or more). */
export function triggers(d: AppData, today = todayISO()): Trigger[] {
  const recent = d.appPauses.filter((p) => p.date >= addDays(today, -30));
  const out: Trigger[] = [];
  const withPlace = recent.filter((p) => p.place);
  if (withPlace.length >= 5) {
    const home = withPlace.filter((p) => p.place === 'home').length;
    if (home / withPlace.length >= 0.6) out.push({ id: 'home', label: PLACE_WORD.home, share: home / withPlace.length, n: home, of: withPlace.length });
  }
  const schoolDays = recent.filter((p) => schoolDay(d, p.date));
  if (schoolDays.length >= 5) {
    const after = schoolDays.filter((p) => p.afterSchool).length;
    if (after / schoolDays.length >= 0.4) out.push({ id: 'afterSchool', label: 'in the two hours after school', share: after / schoolDays.length, n: after, of: schoolDays.length });
  }
  const withMood = recent.filter((p) => p.mood !== undefined);
  if (withMood.length >= 4) {
    const low = withMood.filter((p) => (p.mood ?? 5) <= 2).length;
    if (low / withMood.length >= 0.5) out.push({ id: 'lowMood', label: 'after you logged a low mood', share: low / withMood.length, n: low, of: withMood.length });
  }
  if (recent.length >= 8) {
    const wk = recent.filter((p) => { const g = new Date(p.date + 'T12:00:00').getDay(); return g === 0 || g === 6; }).length;
    // Weekends are 2 of 7 days; only say so when they carry well over their share.
    if (wk / recent.length >= 0.5) out.push({ id: 'weekend', label: 'on weekends', share: wk / recent.length, n: wk, of: recent.length });
  }
  return out.sort((a, b) => b.share - a.share);
}

/** A trigger that is true right now, if the app has learned it. Used to step in before the pull. */
export function triggerNow(d: AppData, now = new Date()): Trigger | null {
  if (!learningOn(d) || d.about?.dismissed?.includes('triggers')) return null;
  const ts = triggers(d);
  if (!ts.length) return null;
  const ctx = pauseContext(d, now);
  const school = schoolDay(d, todayISO());
  const justOut = !!school && minuteOf(now) >= school.end && minuteOf(now) - school.end <= 30;
  for (const t of ts) {
    if (t.id === 'afterSchool' && justOut) return t;
    if (t.id === 'lowMood' && ctx.mood !== undefined && ctx.mood <= 2) return t;
  }
  return null;
}

// ---------- E: what helped last time ----------

export interface Helped { label: string; days: number; of: number; kind: 'outside' | 'habit' | 'focus' | 'person' | 'rest' | 'step' }

/**
 * Days that started low (a mood of 1–2) and got better later the same day:
 * what did you do on those days that you didn't on the low days that stayed low?
 */
export function whatHelped(d: AppData, today = todayISO()): Helped | null {
  if (!learningOn(d)) return null;
  const days = lastNDays(90, addDays(today, -1));
  const lowDays: { date: string; recovered: boolean }[] = [];
  for (const date of days) {
    const ms = d.moods.filter((m) => m.date === date).sort((a, b) => a.at.localeCompare(b.at));
    const firstLow = ms.findIndex((m) => m.level <= 2);
    if (firstLow < 0) continue;
    const later = ms.slice(firstLow + 1);
    if (!later.length) continue;
    lowDays.push({ date, recovered: later.some((m) => m.level >= ms[firstLow].level + 2) });
  }
  const rec = lowDays.filter((x) => x.recovered);
  if (rec.length < 2 || lowDays.length < 3) return null;

  const did = (date: string): { key: string; label: string; kind: Helped['kind'] }[] => {
    const out: { key: string; label: string; kind: Helped['kind'] }[] = [];
    if (d.outdoor.some((o) => o.date === date && o.minutes >= 10)) out.push({ key: 'out', label: 'getting outside', kind: 'outside' });
    if (d.focusSessions.some((f) => f.date === date)) out.push({ key: 'focus', label: 'a focus block', kind: 'focus' });
    for (const h of d.habits) if (d.checks.some((c) => c.habitId === h.id && c.date === date)) out.push({ key: `h-${h.id}`, label: `"${h.name}"`, kind: 'habit' });
    const ps = d.appPauses.filter((p) => p.date === date);
    if (ps.some((p) => p.helped === 'reached')) out.push({ key: 'person', label: 'reaching out to someone', kind: 'person' });
    if (ps.some((p) => p.helped === 'rested')) out.push({ key: 'rest', label: 'a real rest', kind: 'rest' });
    if (ps.some((p) => p.helped === 'step')) out.push({ key: 'step', label: 'doing one small step', kind: 'step' });
    return out;
  };
  const tally = new Map<string, { label: string; kind: Helped['kind']; rec: number; stay: number }>();
  for (const x of lowDays) for (const t of did(x.date)) {
    const cur = tally.get(t.key) ?? { label: t.label, kind: t.kind, rec: 0, stay: 0 };
    if (x.recovered) cur.rec += 1; else cur.stay += 1;
    tally.set(t.key, cur);
  }
  const stayN = lowDays.length - rec.length;
  const best = [...tally.values()]
    .filter((t) => t.rec >= 2 && t.rec / rec.length > (stayN ? t.stay / stayN : 0) + 0.2)
    .sort((a, b) => b.rec / rec.length - a.rec / rec.length)[0];
  return best ? { label: best.label, days: best.rec, of: rec.length, kind: best.kind } : null;
}

// ---------- G and 21: energy forecast and your best hours ----------

/** Your best two-hour stretches, from when your mood check-ins are highest. Minutes since midnight. */
export function bestHours(d: AppData, today = todayISO()): { start: number; avg: number }[] {
  if (!learningOn(d)) return [];
  const since = addDays(today, -60);
  const buckets = new Map<number, number[]>();
  for (const m of d.moods) {
    if (m.date < since) continue;
    const t = parseHHMM(m.at);
    if (t === null || t < 6 * 60) continue;
    const b = Math.floor(t / 120) * 120;
    buckets.set(b, [...(buckets.get(b) ?? []), m.level]);
  }
  const all = [...buckets.entries()].filter(([, xs]) => xs.length >= 3).map(([start, xs]) => ({ start, avg: avg(xs) }));
  if (all.length < 3) return [];
  const overall = avg(all.map((x) => x.avg));
  return all.filter((x) => x.avg >= overall + 0.3).sort((a, b) => b.avg - a.avg).slice(0, 2).sort((a, b) => a.start - b.start);
}

export const inBestHours = (d: AppData, now = new Date()): boolean => {
  const m = minuteOf(now);
  return bestHours(d).some((b) => m >= b.start && m < b.start + 120);
};

export const hoursLine = (hs: { start: number }[]): string =>
  hs.map((h) => `${fmtMinute(h.start)}–${fmtMinute((h.start + 120) % 1440)}`).join(' and ');

export interface Forecast { level: 'low' | 'okay' | 'good'; reasons: string[] }

/** A guess at today's energy from last night's sleep, yesterday, and how full today is. */
export function energyForecast(d: AppData, now = new Date()): Forecast | null {
  if (!learningOn(d)) return null;
  const t = todayISO();
  let score = 0;
  const reasons: string[] = [];
  const sleep = d.sleepLogs.find((l) => l.date === t);
  const goal = (d.settings.sleepGoalHours || 8) * 60;
  if (sleep) {
    const h = r1(sleep.minutes / 60);
    if (sleep.minutes < goal - 60) { score -= 2; reasons.push(`${h} hours of sleep`); }
    else if (sleep.minutes >= goal - 15) { score += 1; reasons.push(`a full night (${h} hours)`); }
  }
  const y = dayScore(d, addDays(t, -1));
  if (y !== null && y <= 2) { score -= 1; reasons.push('yesterday was hard'); }
  if (y !== null && y >= 4) { score += 1; reasons.push('yesterday went well'); }
  const school = schoolDay(d, t);
  if (school && school.end - school.start >= 6 * 60) { score -= 1; reasons.push(`school until ${fmtMinute(school.end)}`); }
  const tasks = d.tasks.filter((k) => k.date === t && !k.done).length;
  if (tasks >= 5) { score -= 1; reasons.push(`${tasks} things on your list`); }
  // What the energy check-ins say about this weekday, when there are enough.
  const dow = now.getDay();
  const same = d.energy.filter((e) => e.date >= addDays(t, -56) && new Date(e.date + 'T12:00:00').getDay() === dow).map((e) => e.level);
  const all = d.energy.filter((e) => e.date >= addDays(t, -56)).map((e) => e.level);
  if (same.length >= 3 && all.length >= 10) {
    const g = avg(same) - avg(all);
    if (g <= -0.6) { score -= 1; reasons.push('this weekday is usually lower'); }
    if (g >= 0.6) { score += 1; reasons.push('this weekday is usually good'); }
  }
  if (!reasons.length) return null;
  return { level: score <= -2 ? 'low' : score >= 2 ? 'good' : 'okay', reasons };
}

/** A task that feels hard: it has a first step, or it has already slid to another day. */
export const isHardTask = (k: { firstStep?: string; moved?: number }) => !!k.firstStep || (k.moved ?? 0) >= 1;

// ---------- B: 7-day experiments ----------

export interface ExperimentIdea { id: string; title: string; why: string; icon: IconName }

export const EXPERIMENT_IDEAS: ExperimentIdea[] = [
  { id: 'outside-20', title: '20 minutes outside every day', why: 'See if time outside changes your days.', icon: 'Trees' },
  { id: 'morning-walk', title: 'A 10-minute walk before noon', why: 'Light and movement early, before anything else.', icon: 'Walk' },
  { id: 'phone-bed', title: 'Phone out of the bedroom at night', why: 'See if your sleep and mornings change.', icon: 'MoonStars' },
  { id: 'no-games-first', title: 'No games until school or work is done', why: 'Do the hard part first, then play.', icon: 'Gamepad' },
  { id: 'message-one', title: 'Message one person every day', why: 'See if staying in touch lifts you.', icon: 'Message' },
  { id: 'read-bed', title: 'Read on paper for 10 minutes before bed', why: 'A calmer end to the day than a screen.', icon: 'Book' },
];

/** Ideas in the order that fits what the app already noticed about you. */
export function experimentIdeas(d: AppData, noticedIds: string[]): ExperimentIdea[] {
  const tried = new Set((d.about?.experiments ?? []).map((e) => e.id));
  const rank = (i: ExperimentIdea) => {
    let r = tried.has(i.id) ? 10 : 0;
    if (i.id === 'outside-20' && noticedIds.some((x) => x === 'outside-days')) r -= 3;
    if (i.id === 'phone-bed' && noticedIds.some((x) => x === 'sleep-days')) r -= 3;
    if (i.id === 'no-games-first' && (d.about?.pulls ?? []).some((p) => /game/i.test(p))) r -= 2;
    if (i.id === 'message-one' && (d.about?.goals ?? []).some((g) => /friend/i.test(g))) r -= 2;
    return r;
  };
  return [...EXPERIMENT_IDEAS].sort((a, b) => rank(a) - rank(b));
}

export const experimentDay = (e: Experiment, today = todayISO()): number =>
  Math.round((new Date(today + 'T12:00:00').getTime() - new Date(e.start + 'T12:00:00').getTime()) / 86400000) + 1;

/** Closes an experiment: how the days you did it went, against the two weeks before it started. */
export function finishExperiment(d: AppData, e: Experiment): ExperimentResult {
  const days = Array.from({ length: e.days }, (_, i) => addDays(e.start, i));
  const during = days.filter((x) => e.done.includes(x)).map((x) => dayScore(d, x)).filter((x): x is number => x !== null);
  const before = lastNDays(14, addDays(e.start, -1)).map((x) => dayScore(d, x)).filter((x): x is number => x !== null);
  return {
    id: e.id, title: e.title, start: e.start, end: days[days.length - 1], doneDays: e.done.length, days: e.days,
    during: during.length >= 3 ? r1(avg(during)) : null,
    before: before.length >= 4 ? r1(avg(before)) : null,
  };
}

/** One plain sentence on what an experiment showed. */
export function resultLine(r: ExperimentResult): string {
  if (r.doneDays < 3) return `You did it ${r.doneDays} of ${r.days} days, not enough to tell.`;
  if (r.during === null || r.before === null) return `You did it ${r.doneDays} of ${r.days} days. Log your mood or rate your days next time, and I can tell you if it helped.`;
  const gap = r1(r.during - r.before);
  if (gap >= 0.4) return `It helped. Your days averaged ${r.during} of 5 when you did it, against ${r.before} in the two weeks before.`;
  if (gap <= -0.4) return `Your days averaged ${r.during} when you did it, against ${r.before} before. It may not be for you, or the week was hard for other reasons.`;
  return `No clear change: ${r.during} of 5 when you did it, ${r.before} before. That's worth knowing too.`;
}

// ---------- I: more of what you enjoyed ----------

const SIMILAR: Record<string, string[]> = {
  park: ['A park you haven\'t been to yet', 'A walk along water: a river, lake or canal', 'A trail just outside town'],
  library: ['A different library or a bookshop', 'A study café', 'A museum on a free day'],
  gym: ['A class you\'ve never tried', 'An outdoor workout spot', 'A pool'],
  market: ['A market in another part of town', 'A flea market', 'A food hall'],
  cafe: ['A café you haven\'t tried', 'A bakery across town', 'A tea house'],
  walk: ['A walk somewhere new, without headphones', 'A walk to a viewpoint', 'A long walk with a friend'],
  nature: ['A forest or nature reserve nearby', 'Watch the sunset from somewhere high', 'A walk at golden hour'],
  sport: ['A different sport for one session', 'A pick-up game at a court', 'Cycling a new route'],
  errand: ['Combine an errand with a walk home the long way'],
};

export interface TryNext { title: string; because: string }

/** New things to try, like the ones you enjoyed most. */
export function moreLikeThis(d: AppData): TryNext[] {
  const out: TryNext[] = [];
  const seen = new Set<string>();
  const add = (title: string, because: string) => { if (!seen.has(title)) { seen.add(title); out.push({ title, because }); } };
  // What you said you loved comes first.
  for (const l of [...(d.about?.loved ?? [])].reverse().slice(0, 3)) {
    const place = d.places.find((p) => p.name === l.title);
    const ideas = place ? SIMILAR[place.kind] : l.kind === 'book' ? [] : SIMILAR.walk;
    if (l.kind === 'book') {
      const b = d.books.find((x) => x.title === l.title);
      if (b?.author) add(`Another book by ${b.author}`, `You loved ${b.title}.`);
      continue;
    }
    if (ideas?.[0]) add(ideas[0], `You loved ${l.title}.`);
  }
  // Then the kinds you keep going back to.
  const fav = d.places.filter((p) => p.visits >= 3).sort((a, b) => b.visits - a.visits)[0];
  if (fav) for (const t of (SIMILAR[fav.kind] ?? []).slice(0, 2)) add(t, `You keep going back to ${fav.name}.`);
  const kinds = new Map<string, number>();
  for (const o of d.outdoor.filter((x) => x.date >= addDays(todayISO(), -60))) kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1);
  const topKind = [...kinds.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topKind && topKind[1] >= 4) for (const t of (SIMILAR[topKind[0]] ?? []).slice(0, 2)) add(t, `You log a lot of ${topKind[0] === 'errand' ? 'errands' : topKind[0] === 'walk' ? 'walks' : topKind[0]}.`);
  const finished = d.books.filter((b) => b.finishedAt && b.author).sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''))[0];
  if (finished) add(`Another book by ${finished.author}`, `You finished ${finished.title}.`);
  for (const like of (d.about?.outside ?? []).slice(0, 2)) add(`${like}, somewhere new`, 'You said you like it.');
  return out.slice(0, 5);
}

// ---------- J: then and now ----------

export interface ThenNow {
  label: string;
  icon: IconName;
  start?: string; // Day 0
  before?: string; // the 30 days before
  now: string; // the last 30 days
  better: boolean | null; // null when it can't tell
}

/** The last 30 days next to Day 0 and the 30 days before. Only rows with something to compare. */
export function thenAndNow(d: AppData, today = todayISO()): ThenNow[] {
  const last = new Set(lastNDays(30, today));
  const prev = new Set(lastNDays(30, addDays(today, -30)));
  const rows: ThenNow[] = [];
  const b = d.baseline;
  const per = <T extends { date: string }>(xs: T[], days: Set<string>, v: (x: T) => number) => {
    const by = new Map<string, number>();
    for (const x of xs) if (days.has(x.date)) by.set(x.date, (by.get(x.date) ?? 0) + v(x));
    return by.size ? avg([...by.values()]) : null;
  };
  const row = (label: string, icon: IconName, base: number | undefined, a: number | null, n: number | null, fmt: (x: number) => string, higherBetter: boolean) => {
    if (n === null) return;
    const ref = a ?? base; // green or amber against last month; Day 0 when there is no last month
    rows.push({
      label, icon,
      start: base !== undefined ? fmt(base) : undefined,
      before: a !== null ? fmt(a) : undefined,
      now: fmt(n),
      better: ref === null || ref === undefined || Math.abs(n - ref) < 0.05 * Math.max(1, ref) ? null : higherBetter ? n > ref : n < ref,
    });
  };
  row('Screen time a day', 'Phone', b?.screenHours, per(d.screenLogs, prev, (x) => x.hours), per(d.screenLogs, last, (x) => x.hours), (x) => `${r1(x)} h`, false);
  // Time outside counts every day, including days with none.
  const outDays = (days: Set<string>) => { const tot = d.outdoor.filter((o) => days.has(o.date)).reduce((s, o) => s + o.minutes, 0); return d.outdoor.some((o) => days.has(o.date)) ? tot / days.size : null; };
  row('Time outside a day', 'Trees', b?.outdoorMinutes, outDays(prev), outDays(last), (x) => `${Math.round(x)} min`, true);
  row('Sleep a night', 'Bed', b?.sleepHours, per(d.sleepLogs, prev, (x) => x.minutes / 60), per(d.sleepLogs, last, (x) => x.minutes / 60), (x) => `${r1(x)} h`, true);
  const score = (days: Set<string>) => { const xs = [...days].map((x) => dayScore(d, x)).filter((x): x is number => x !== null); return xs.length >= 5 ? avg(xs) : null; };
  row('How your days went', 'Smile', undefined, score(prev), score(last), (x) => `${r1(x)} of 5`, true);
  const pulls = (days: Set<string>) => (d.appPauses.length ? d.appPauses.filter((p) => days.has(p.date)).length : null);
  row('Pauses before games and apps', 'Gamepad', undefined, pulls(prev), pulls(last), (x) => `${Math.round(x)}`, false);
  return rows;
}
