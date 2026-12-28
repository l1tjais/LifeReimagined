// What to drop: once a month the app looks for the parts of it you haven't used in a while
// (and habits you haven't ticked) and offers to hide them. Hiding uses the same switches as
// Settings > What you use, so nothing is ever deleted, and a paused habit keeps all its days.
import type { AppData, DropReviewState, Habit } from '../types';
import type { TabId } from '../app/Shell';
import { FEATURE_AREAS, featureOn } from './features';
import type { AreaId, FeatureId } from './features';
import { daysSinceStart } from './selectors';
import { lastNDays, todayISO } from './date';

/** How long something has to sit unused before the app mentions it. */
export const UNUSED_DAYS = 30;
/** After "Keep it", the app doesn't ask about that thing again for this long. */
export const KEEP_DAYS = 90;

export interface DropIdea {
  /** A part id, or `habit:<id>` for a habit. */
  key: string;
  kind: 'feature' | 'habit';
  name: string;
  /** Why it's suggested, in plain words. */
  why: string;
  feature?: FeatureId;
  habitId?: string;
}

const iso = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** New ids end in the time they were made (see uid()); older and ready-made ones don't. */
export function idDay(id: string | undefined): string | null {
  if (!id || id.length < 14) return null;
  const ms = parseInt(id.slice(8), 36);
  // Only trust times between 2024 and a day from now.
  if (!Number.isFinite(ms) || ms < 1704067200000 || ms > Date.now() + 86400000) return null;
  return iso(ms);
}

const latest = (days: (string | null | undefined)[]): string | null => {
  let best: string | null = null;
  for (const d of days) if (d && /^\d{4}-\d{2}-\d{2}/.test(d) && (!best || d > best)) best = d.slice(0, 10);
  return best;
};

/** The first day the app could have seen you use something: when you started, or when it began noticing. */
function startDay(d: AppData): string | null {
  const n = daysSinceStart(d);
  if (n !== null) return lastNDays(n + 1)[0];
  return d.settings.dropReview?.since ?? null;
}

type Use =
  /** The last day you used it (null: never). */
  | { last: string | null }
  /** It works by itself (filled in from the phone, or something still running), so never suggest it. */
  | 'busy';

/** When each part was last used, from what you saved. Parts not listed are never suggested. */
function lastUse(d: AppData, id: FeatureId, cutoff: string): Use | undefined {
  switch (id) {
    case 'health.checkin': return { last: latest([...d.energy.map((x) => x.date), ...d.moods.map((x) => x.date), ...d.ratings.map((x) => x.date)]) };
    case 'health.weight': return { last: latest(d.weighIns.map((x) => x.date)) };
    case 'health.water': return { last: latest(d.water.map((x) => x.date)) };
    case 'health.sleep':
      if (d.sleepLogs.some((x) => x.auto && x.date >= cutoff)) return 'busy';
      return { last: latest([...d.sleepLogs.map((x) => x.date), ...d.lightChecks.map((x) => x.date)]) };
    case 'health.screens':
      if (d.screenLogs.some((x) => x.auto && x.date >= cutoff)) return 'busy';
      return { last: latest(d.screenLogs.map((x) => x.date)) };
    case 'health.reading':
      if (d.books.some((b) => !b.finishedAt)) return 'busy';
      return { last: latest(d.books.flatMap((b) => [b.finishedAt, idDay(b.id)])) };
    case 'money': return { last: latest(d.transactions.flatMap((x) => [x.date, idDay(x.id)])) };
    case 'money.bills': return d.fixedBills.length ? 'busy' : { last: null };
    case 'money.saving': return d.bins.length || d.debts.length || (d.settings.outingPotCents ?? 0) > 0 ? 'busy' : { last: null };
    case 'money.beforeBuy': return { last: latest(d.wants.flatMap((w) => [iso(w.addedAt), w.decidedOn])) };
    case 'meals': return { last: latest([...d.mealPlan.map((x) => x.date), ...d.shopping.map((x) => idDay(x.id))]) };
    case 'plans': return { last: latest(d.tasks.map((x) => idDay(x.id))) };
    case 'plans.school': return d.schoolClasses.length ? 'busy' : { last: null };
    case 'plans.weekPlan': return { last: d.settings.weekPlannedFor ?? null };
    case 'life.outside': return { last: latest(d.outdoor.filter((x) => !x.workoutId).map((x) => x.date)) };
    case 'life.focus': return { last: latest(d.focusSessions.map((x) => x.date)) };
    case 'life.skills': return { last: latest(d.skills.flatMap((s) => [s.createdAt, ...s.practice.map((p) => p.date)])) };
    case 'life.people': return { last: latest(d.people.flatMap((p) => [p.lastContact, p.lastMet, idDay(p.id)])) };
    case 'life.places': return { last: latest(d.places.flatMap((p) => [p.lastVisit, p.addedOn])) };
    case 'life.lookingBack': return { last: latest(d.memories.map((x) => x.date)) };
    case 'life.review': return { last: latest(d.reviews.map((x) => x.weekOf)) };
    case 'life.chapters':
      if (d.chapters.some((c) => !c.closedOn && c.end >= cutoff)) return 'busy';
      return { last: latest(d.chapters.flatMap((c) => [c.start, c.closedOn])) };
    default: return undefined;
  }
}

const sinceText = (last: string | null): string => (last ? 'Not used in over a month' : 'Not used yet');

/** Is this still inside its "Keep it" time? */
const keptNow = (d: AppData, key: string, t: string): boolean => {
  const on = d.settings.dropReview?.kept?.[key];
  return !!on && on > lastNDays(KEEP_DAYS, t)[0];
};

/** A habit's first day: from its id, or when you started. */
const habitStart = (d: AppData, h: Habit): string | null => idDay(h.id) ?? startDay(d);

/**
 * What you could drop right now: screens you haven't opened, parts you haven't used and habits you
 * haven't ticked in a month. Empty until the app has been in use for a month.
 */
export function dropIdeas(d: AppData, t = todayISO()): DropIdea[] {
  const cutoff = lastNDays(UNUSED_DAYS, t)[0]; // the first of the last 30 days
  const start = startDay(d);
  if (!start || start > cutoff) return [];
  const st = d.settings.dropReview;
  const out: DropIdea[] = [];

  // Whole screens you haven't opened for a month (only once the app has watched that long).
  const watching = !!st?.since && st.since <= cutoff;
  const quietAreas = new Set<AreaId>();
  for (const area of FEATURE_AREAS) {
    if (!featureOn(d, area.id) || !watching) continue;
    const opened = st?.opened?.[area.id];
    if (opened && opened >= cutoff) continue;
    const use = lastUse(d, area.id, cutoff);
    if (use === 'busy' || (use && use.last && use.last >= cutoff)) continue;
    quietAreas.add(area.id);
    if (keptNow(d, area.id, t)) continue;
    out.push({ key: area.id, kind: 'feature', feature: area.id, name: area.name, why: opened ? 'You haven’t opened it in over a month' : 'You haven’t opened it yet' });
  }

  // Parts of a screen you use, that have sat unused.
  for (const area of FEATURE_AREAS) {
    if (!featureOn(d, area.id) || quietAreas.has(area.id)) continue;
    for (const p of area.parts) {
      if (!featureOn(d, p.id) || keptNow(d, p.id, t)) continue;
      const use = lastUse(d, p.id, cutoff);
      if (!use || use === 'busy' || (use.last && use.last >= cutoff)) continue;
      out.push({ key: p.id, kind: 'feature', feature: p.id, name: `${p.name} (${area.name})`, why: sinceText(use.last) });
    }
  }

  // Habits you haven't ticked in a month.
  if (featureOn(d, 'health.habits')) {
    for (const h of d.habits) {
      if (h.archived || keptNow(d, `habit:${h.id}`, t)) continue;
      const from = habitStart(d, h);
      if (!from || from > cutoff) continue;
      const lastCheck = latest(d.checks.filter((c) => c.habitId === h.id).map((c) => c.date));
      if (lastCheck && lastCheck >= cutoff) continue;
      out.push({ key: `habit:${h.id}`, kind: 'habit', habitId: h.id, name: h.name, why: lastCheck ? 'Not ticked in over a month' : 'Never ticked yet' });
    }
  }
  return out;
}

/** Show the monthly tidy on Today? In the first week of a month you haven't looked at it yet. */
export function dropReviewDue(d: AppData, t = todayISO()): boolean {
  return Number(t.slice(8, 10)) <= 7 && d.settings.dropReview?.seen !== t.slice(0, 7) && dropIdeas(d, t).length > 0;
}

/** Notes the day a screen was opened (at most one save per screen per day). */
export function noteOpened(d: AppData, tab: TabId, t = todayISO()): boolean {
  const st = d.settings.dropReview;
  const area = tab === 'home' || tab === 'settings' ? null : (tab as AreaId);
  if (st?.since && (!area || st.opened?.[area] === t)) return false;
  const next: DropReviewState = { ...st, since: st?.since ?? t };
  if (area) next.opened = { ...st?.opened, [area]: t };
  d.settings.dropReview = next;
  return true;
}

/** True when noteOpened would change something, so the store isn't touched for nothing. */
export function needsNote(d: AppData, tab: TabId, t = todayISO()): boolean {
  const st = d.settings.dropReview;
  if (!st?.since) return true;
  if (tab === 'home' || tab === 'settings') return false;
  return st.opened?.[tab as AreaId] !== t;
}
