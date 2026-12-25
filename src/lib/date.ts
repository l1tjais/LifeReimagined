export const isoOf = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Local calendar date for right now. (toISOString() is UTC, which is still
// "yesterday" for the first hours after local midnight east of UTC.)
export const todayISO = (): string => isoOf(new Date());

export const addDays = (iso: string, n: number): string => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return isoOf(d);
};

export const lastNDays = (n: number, endISO: string = todayISO()): string[] => {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(endISO, -i));
  return out;
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const weekdayShort = (iso: string): string => WEEKDAYS[new Date(iso + 'T12:00:00').getDay()];

export const prettyDate = (iso: string): string => {
  const d = new Date(iso + 'T12:00:00');
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
};

export const monthLabel = (iso: string): string => MONTHS[new Date(iso + 'T12:00:00').getMonth()];

export const daysInMonth = (iso: string): number => {
  const d = new Date(iso + 'T12:00:00');
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};

export const greeting = (): string => {
  const h = new Date().getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
};

export type Daypart = 'morning' | 'afternoon' | 'night';

export const daypart = (d: Date = new Date()): Daypart => {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 19) return 'afternoon';
  return 'night';
};

// Parse "HH:MM" into minutes since midnight; null when unset or invalid.
export const parseHHMM = (t: string | undefined | null): number | null => {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
};

export const isPastSunset = (sunset: string | undefined | null, now: Date = new Date()): boolean => {
  const sunsetMin = parseHHMM(sunset);
  if (sunsetMin === null) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Midnight / post-midnight sunsets (00:00–04:59) only apply during late-night hours, not all day.
  if (sunsetMin < 5 * 60) return nowMin >= sunsetMin && nowMin < 5 * 60;
  return nowMin >= sunsetMin;
};

// The Monday (YYYY-MM-DD) of the week a Sunday review belongs to.
// On Sunday that's the Monday just past; during the Monday-morning grace
// window it's the Monday that just ended (the week being closed).
export const reviewWeekOf = (now: Date = new Date()): string => {
  const back = now.getDay() === 1 ? 7 : (now.getDay() + 6) % 7;
  const d = new Date(now);
  d.setDate(now.getDate() - back);
  return isoOf(d);
};
