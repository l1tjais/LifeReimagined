// Morning launch and evening wind-down: when they're due, and what to suggest.
import type { AppData, DayCheckin, Task } from '../../types';
import { featureOn } from '../../lib/features';
import { isoOf, parseHHMM } from '../../lib/date';
import { habitsToday, checkedOn } from '../../lib/selectors';

export const checkinOn = (d: AppData, date: string): DayCheckin | undefined => d.checkins.find((c) => c.date === date);

/** Get today's row, making it if needed (inside update()). */
export function checkinRow(d: AppData, date: string): DayCheckin {
  let c = d.checkins.find((x) => x.date === date);
  if (!c) { c = { date }; d.checkins.push(c); if (d.checkins.length > 800) d.checkins.splice(0, d.checkins.length - 800); }
  return c;
}

/** The morning launch shows from 4 am until noon, until you do it or say "not today". */
export function launchDue(d: AppData, now = new Date()): boolean {
  if (!featureOn(d, 'plans.rhythm') || !d.settings.onboarded) return false;
  const h = now.getHours();
  if (h < 4 || h >= 12) return false;
  const c = checkinOn(d, isoOf(now));
  return !c?.launchedAt && !c?.skippedLaunch;
}

/** When the evening starts: an hour before digital sunset, or 20:00. */
export function eveningStart(d: AppData): number {
  const sunset = parseHHMM(d.settings.sunsetTime);
  return sunset !== null ? Math.max(17 * 60, Math.min(21 * 60, sunset - 60)) : 20 * 60;
}

export function windDownDue(d: AppData, now = new Date()): boolean {
  if (!featureOn(d, 'plans.rhythm') || !d.settings.onboarded) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < eveningStart(d)) return false;
  const c = checkinOn(d, isoOf(now));
  return !c?.windDownAt && !c?.skippedWindDown;
}

export const winsOn = (d: AppData, date: string): Task[] => d.tasks.filter((t) => t.win && t.date === date);

/** Ideas for today's wins: your big thing, what's planned today, then habits still open. */
export function winIdeas(d: AppData, today: string): { text: string; taskId?: string }[] {
  const out: { text: string; taskId?: string }[] = [];
  const big = d.settings.bigThing;
  if (big && big.date === today && big.text.trim()) out.push({ text: big.text.trim() });
  for (const t of d.tasks.filter((x) => !x.done && x.date === today && !x.win)) out.push({ text: t.title, taskId: t.id });
  for (const h of habitsToday(d).filter((h) => !checkedOn(d, h.id, today))) out.push({ text: h.name });
  const seen = new Set<string>();
  return out.filter((x) => { const k = x.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
}

export const PC_TV_CHOICES: { min: number; label: string }[] = [
  { min: 0, label: 'None' }, { min: 30, label: '30 min' }, { min: 60, label: '1 h' },
  { min: 120, label: '2 h' }, { min: 180, label: '3 h' }, { min: 240, label: '4 h +' },
];
