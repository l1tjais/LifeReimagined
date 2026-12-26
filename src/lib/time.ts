// Local wall-clock helpers.
//
// `new Date().toISOString()` is UTC, so its first 10 chars can differ from the
// user's local calendar date around midnight (e.g. a late-night log west of
// UTC could land on tomorrow's date). `isoOf` in date.ts already uses the local
// calendar, so we mirror that here for "now".
import { isoOf } from './date';

/** Local calendar date for right now, as YYYY-MM-DD. */
export const todayLocalISO = (): string => isoOf(new Date());

/** Local wall-clock time for right now, as HH:mm (24h). */
export const localHHmm = (): string =>
  new Date().toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    // hourCycle h23, not hour12:false: some engines print midnight as "24:05".
    hourCycle: 'h23',
  });
