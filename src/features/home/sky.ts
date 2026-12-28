// Today follows the sky: a soft wash at the top of Today and the glow in the big
// tile change with the real sun where you are (sunrise glow, clear day, golden
// hour, dusk, a dim evening). Only Today changes; cards, text and the other
// screens keep the Calm look you picked.
import type { AppData } from '../../types';
import { parseHHMM } from '../../lib/date';
import { DEFAULT_COORDS, solarTimes } from '../../lib/solar';
import { quietSettings, wakeFor } from '../quiet/quietLogic';

export type SkyPhase = 'night' | 'dawn' | 'morning' | 'day' | 'golden' | 'dusk';

type RGBA = [number, number, number, number];

interface SkyStop {
  /** Minutes since midnight. */
  at: number;
  phase: SkyPhase;
  /** The wash behind the top of Today. */
  wash: RGBA;
  /** A second, lower tint, so the wash reads as a little sky rather than a flat band. */
  wash2: RGBA;
  /** The glow inside the big tile. */
  glow: RGBA;
}

const NIGHT = { wash: [58, 66, 140, 0.13], wash2: [30, 36, 80, 0.05], glow: [170, 190, 255, 0.14] } as const;
const DAWN = { wash: [255, 140, 120, 0.22], wash2: [255, 196, 140, 0.12], glow: [255, 150, 130, 0.32] } as const;
const MORNING = { wash: [255, 196, 120, 0.14], wash2: [140, 200, 255, 0.08], glow: [255, 200, 120, 0.28] } as const;
const DAY = { wash: [100, 176, 255, 0.13], wash2: [180, 220, 255, 0.06], glow: [255, 230, 180, 0.2] } as const;
const GOLDEN = { wash: [255, 170, 70, 0.22], wash2: [255, 120, 80, 0.08], glow: [255, 170, 60, 0.4] } as const;
const DUSK = { wash: [196, 104, 170, 0.18], wash2: [90, 80, 170, 0.08], glow: [235, 120, 160, 0.28] } as const;

const stop = (at: number, phase: SkyPhase, c: { wash: readonly number[]; wash2: readonly number[]; glow: readonly number[] }): SkyStop => ({
  at, phase, wash: [...c.wash] as RGBA, wash2: [...c.wash2] as RGBA, glow: [...c.glow] as RGBA,
});

const mix = (a: RGBA, b: RGBA, t: number): RGBA =>
  [0, 1, 2, 3].map((i) => (i < 3 ? Math.round(a[i] + (b[i] - a[i]) * t) : +(a[i] + (b[i] - a[i]) * t).toFixed(3))) as RGBA;

const css = (c: RGBA) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3]})`;

export interface Sky {
  phase: SkyPhase;
  wash: string;
  wash2: string;
  glow: string;
  /** Where the sun (or moon) sits across the big tile, 0 = left edge, 1 = right edge. */
  sunX: number;
  /** How high it is, 0 = on the horizon, 1 = noon. */
  sunY: number;
  sunriseMin: number;
  sunsetMin: number;
}

/** Sunrise and sunset for today where you are (your saved spot, or the default city). */
export function sunToday(data: AppData, now: Date): { sunrise: number; sunset: number } {
  const s = solarTimes(now, data.settings.locationLat ?? DEFAULT_COORDS.lat, data.settings.locationLon ?? DEFAULT_COORDS.lon);
  // Midnight sun or polar night: fall back to a plain 7 to 19 day.
  return s ? { sunrise: s.sunriseMin, sunset: s.sunsetMin } : { sunrise: 7 * 60, sunset: 19 * 60 };
}

/** The sky right now, as colors for Today. Pure, so it is easy to test. */
export function skyAt(minute: number, sunrise: number, sunset: number): Sky {
  const noon = Math.round((sunrise + sunset) / 2);
  const stops: SkyStop[] = [
    stop(sunrise - 80, 'night', NIGHT),
    stop(sunrise - 10, 'dawn', DAWN),
    stop(sunrise + 70, 'morning', MORNING),
    stop(Math.min(noon, sunrise + 200), 'day', DAY),
    stop(Math.max(noon, sunset - 120), 'day', DAY),
    stop(sunset - 30, 'golden', GOLDEN),
    stop(sunset + 25, 'dusk', DUSK),
    stop(sunset + 90, 'night', NIGHT),
  ].sort((a, b) => a.at - b.at);

  let c: { phase: SkyPhase; wash: RGBA; wash2: RGBA; glow: RGBA };
  if (minute <= stops[0].at || minute >= stops[stops.length - 1].at) {
    c = stop(0, 'night', NIGHT);
  } else {
    const i = stops.findIndex((s) => s.at > minute);
    const a = stops[i - 1];
    const b = stops[i];
    const t = b.at === a.at ? 1 : (minute - a.at) / (b.at - a.at);
    c = { phase: t < 0.5 ? a.phase : b.phase, wash: mix(a.wash, b.wash, t), wash2: mix(a.wash2, b.wash2, t), glow: mix(a.glow, b.glow, t) };
  }

  // The sun crosses the tile from left to right during daylight; at night the moon waits top right.
  const daylight = Math.max(1, sunset - sunrise);
  const p = (minute - sunrise) / daylight;
  const up = p >= 0 && p <= 1;
  const sunX = up ? 0.08 + p * 0.8 : 0.82;
  const sunY = up ? Math.sin(p * Math.PI) : 0.8;

  return { phase: c.phase, wash: css(c.wash), wash2: css(c.wash2), glow: css(c.glow), sunX, sunY, sunriseMin: sunrise, sunsetMin: sunset };
}

export interface DaySpan {
  /** Your day starts (wake) and ends (bed), minutes since midnight; bed can be past midnight (> 1440). */
  start: number;
  end: number;
  /** 0 to 1, how much of your waking day has gone. */
  progress: number;
  /** Minutes until bedtime, or null before you're up or after bedtime. */
  leftMin: number | null;
  state: 'before' | 'day' | 'after';
  /** Your digital sunset, placed on the same line (0 to 1), if it falls inside the day. */
  sunsetAt: number | null;
}

/**
 * How far your day is: from when you wake to when you go to bed, using the
 * same times as phone-free mornings and bedtimes (or your sleep log).
 */
export function daySpan(data: AppData, now: Date): DaySpan {
  const q = quietSettings(data);
  const start = wakeFor(q, now);
  let end = parseHHMM(q.bed) ?? 23 * 60;
  if (end <= start) end += 1440;
  let m = now.getHours() * 60 + now.getMinutes();
  // Just after midnight but before a late bedtime still counts as last night's day.
  if (m < start && m + 1440 < end) m += 1440;
  const len = end - start;
  const ds = parseHHMM(data.settings.sunsetTime);
  const dsm = ds === null ? null : ds < start ? ds + 1440 : ds;
  const sunsetAt = dsm !== null && dsm > start && dsm < end ? (dsm - start) / len : null;
  if (m < start) return { start, end, progress: 0, leftMin: null, state: 'before', sunsetAt };
  if (m >= end) return { start, end, progress: 1, leftMin: null, state: 'after', sunsetAt };
  return { start, end, progress: (m - start) / len, leftMin: end - m, state: 'day', sunsetAt };
}

/** "5h 20m left", "40 min left". */
export function leftLabel(min: number): string {
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}h ${r}m left` : `${h}h left`;
}
