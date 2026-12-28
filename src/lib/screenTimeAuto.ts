// Fills in the Screen time card from the phone itself (Android only), using
// the usage access the pause already has. Runs when the app opens, when you
// come back to it, and every few minutes while it's open. A number you set by
// hand for a day is kept as it is.
import { useEffect, useRef } from 'react';
import type { AppData, ScreenLog } from '../types';
import { phoneScreenTime } from './pauseGuard';

const EVERY_MS = 5 * 60 * 1000;

/** Minutes to hours with one decimal, the way the card shows them. */
export const toHours = (minutes: number): number => Math.round((minutes / 60) * 10) / 10;

/**
 * Merges what the phone measured into the saved logs. Days you set by hand
 * stay yours; days with nothing on screen are left blank rather than saved as 0,
 * since Android may simply have no record that far back.
 * Returns null when nothing would change.
 */
export function mergePhoneDays(logs: ScreenLog[], days: { date: string; minutes: number }[]): ScreenLog[] | null {
  let changed = false;
  const out = logs.slice();
  for (const day of days) {
    if (!day || typeof day.date !== 'string' || !(day.minutes > 0)) continue;
    const hours = toHours(day.minutes);
    const i = out.findIndex((s) => s.date === day.date);
    if (i === -1) {
      out.push({ date: day.date, hours, auto: true });
      changed = true;
    } else if (out[i].auto && out[i].hours !== hours) {
      out[i] = { date: day.date, hours, auto: true };
      changed = true;
    }
  }
  return changed ? out : null;
}

/**
 * Reads the phone now and saves anything new (and only writes when something
 * changed). True when the phone could be read.
 */
export async function syncPhoneScreenTime(
  current: () => ScreenLog[],
  update: (fn: (d: AppData) => void) => void,
): Promise<boolean> {
  // Ten days (the most the phone hands over) so last week is there to compare with.
  const days = await phoneScreenTime(10);
  if (!days) return false;
  if (!mergePhoneDays(current(), days)) return true;
  update((d) => {
    const next = mergePhoneDays(d.screenLogs, days);
    if (next) d.screenLogs = next;
  });
  return true;
}

export function useScreenTimeAuto(data: AppData, update: (fn: (d: AppData) => void) => void) {
  const dataRef = useRef(data);
  dataRef.current = data;
  const updateRef = useRef(update);
  updateRef.current = update;
  useEffect(() => {
    let busy = false;
    const run = () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      void syncPhoneScreenTime(() => dataRef.current.screenLogs, (fn) => updateRef.current(fn))
        .finally(() => { busy = false; });
    };
    run();
    const timer = window.setInterval(run, EVERY_MS);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('lr:screen-time-sync', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('lr:screen-time-sync', run);
    };
  }, []);
}
