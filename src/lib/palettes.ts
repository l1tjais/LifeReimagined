import type { AccentPalette, LookSettings } from '../types';
import { DEFAULT_COORDS, solarTimes } from './solar';
import { parseHHMM } from './date';

export interface PaletteMeta {
  id: AccentPalette;
  label: string;
  accent: string;
  secondary: string;
  mood: string;
}

// One look for everyone: "Calm" (light grey, white cards, a navy focus tile, bright rings).
// It keeps the stored id 'midnight' so older saves need no rewrite.
export const PALETTES: PaletteMeta[] = [
  { id: 'midnight', label: 'Calm', accent: '#0a6fe0', secondary: '#ffb648', mood: 'Light grey, navy tile, bright rings' },
];

export const DEFAULT_PALETTE: AccentPalette = 'midnight';
export const DEFAULT_CUSTOM_ACCENT = '#ff375f';
export const CUSTOM_SWATCHES = ['#ff375f', '#ff9f0a', '#30d158', '#00c7be', '#0a84ff', '#5e5ce6', '#bf5af2', '#a2845e'];

/** Every older color theme (Horizon, Forest Dawn, Midnight, Paper, Dawn to dusk, Your color…) lands on Calm. */
export function migratePalette(v: unknown): AccentPalette {
  return PALETTES.some((p) => p.id === v) ? (v as AccentPalette) : DEFAULT_PALETTE;
}

// ---------- "Your color": build a readable theme around one color ----------
type RGB = [number, number, number];

function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: RGB) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function luminance([r, g, b]: RGB): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a: RGB, b: RGB): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Nudge a color toward black or white until it reads at 4.5:1 on the given surface. */
function readableOn(c: RGB, surface: RGB, min = 4.5): RGB {
  const toward: RGB = luminance(surface) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  let out = c;
  for (let t = 0; t <= 1 && contrast(out, surface) < min; t += 0.04) out = mix(c, toward, t);
  return out;
}

export const CUSTOM_VARS = ['--accent', '--accent-strong', '--accent-soft', '--accent-contrast', '--hero-grad', '--hero-glow', '--bg-accent-a', '--ring-habits'] as const;

/** CSS variables for "Your color", on top of Midnight's neutral grays. */
export function customAccentVars(hex: string, dark: boolean): Record<string, string> {
  const base = parseHex(hex) ?? parseHex(DEFAULT_CUSTOM_ACCENT)!;
  const surface: RGB = dark ? [28, 28, 30] : [255, 255, 255];
  const accent = readableOn(base, surface);
  const strong = mix(accent, dark ? [255, 255, 255] : [0, 0, 0], 0.18);
  const [r, g, b] = base;
  // Deep, dark hero so white text always reads, tinted by the chosen color.
  const heroA = mix(base, [0, 0, 0], dark ? 0.72 : 0.62);
  const heroB = mix(base, [0, 0, 0], 0.88);
  // The habits ring must stand out on the dark hero card.
  const ring = readableOn(base, heroA, 3.2);
  return {
    '--accent': toHex(accent),
    '--accent-strong': toHex(strong),
    '--accent-soft': `rgba(${r}, ${g}, ${b}, ${dark ? 0.18 : 0.12})`,
    '--accent-contrast': contrast(accent, [255, 255, 255]) >= 3 ? '#ffffff' : '#111111',
    '--hero-grad': `linear-gradient(145deg, ${toHex(heroA)} 0%, ${toHex(heroB)} 100%)`,
    '--hero-glow': `rgba(${r}, ${g}, ${b}, 0.38)`,
    '--bg-accent-a': `rgba(${r}, ${g}, ${b}, ${dark ? 0.08 : 0.07})`,
    '--ring-habits': toHex(ring),
  };
}

/** The canvas color, for the phone's status bar and the browser's theme color. */
export function canvasColor(_palette: AccentPalette, dark: boolean, _daypart: 'morning' | 'afternoon' | 'night', look?: LookSettings): string {
  if (dark) return look?.dark === 'black' ? '#000000' : '#0d111b';
  return look?.canvas === 'warm' ? '#f3f0ea' : '#f2f2f7';
}

// ---------- "Make it yours": small tweaks to the Calm look ----------
export const MAIN_COLORS: { id: NonNullable<LookSettings['main']>; label: string; tile: string; accent: string }[] = [
  { id: 'navy', label: 'Navy', tile: '#26324f', accent: '#0a6fe0' },
  { id: 'pine', label: 'Pine', tile: '#1c4a40', accent: '#0f7a5c' },
  { id: 'ocean', label: 'Ocean', tile: '#16455a', accent: '#0a7b94' },
  { id: 'plum', label: 'Plum', tile: '#3e2c5c', accent: '#7446c9' },
  { id: 'ember', label: 'Ember', tile: '#55291f', accent: '#c4471f' },
  { id: 'graphite', label: 'Graphite', tile: '#333338', accent: '#3a3a40' },
];

export const RING_SETS: { id: NonNullable<LookSettings['rings']>; label: string; colors: [string, string, string] }[] = [
  { id: 'bright', label: 'Bright', colors: ['#30d158', '#2fc8ff', '#ff9f0a'] },
  { id: 'soft', label: 'Soft', colors: ['#86e3a4', '#8fd9ff', '#ffc46b'] },
  { id: 'warm', label: 'Sunset', colors: ['#ffd23f', '#ff6b8b', '#ff9f0a'] },
];

/** True from digital sunset until 5 in the morning. */
export function isEveningNow(sunset: string | undefined, now: Date = new Date()): boolean {
  const s = parseHHMM(sunset);
  if (s === null) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  const morning = 5 * 60;
  return s < morning ? m >= s && m < morning : m >= s || m < morning;
}

/** "By the sun": dark from sunset until sunrise where you are (Bucharest if no place is saved). */
export function isNightNow(lat: number | undefined, lon: number | undefined, now: Date = new Date()): boolean {
  const s = solarTimes(now, lat ?? DEFAULT_COORDS.lat, lon ?? DEFAULT_COORDS.lon);
  const m = now.getHours() * 60 + now.getMinutes();
  if (!s) return now.getHours() >= 20 || now.getHours() < 7;
  return m < s.sunriseMin || m >= s.sunsetMin;
}

/** Drop unknown values so an odd save never breaks the look. */
export function cleanLook(v: unknown): LookSettings | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const pick = <T extends string>(x: unknown, ok: readonly T[]): T | undefined => (ok.includes(x as T) ? (x as T) : undefined);
  const out: LookSettings = {
    main: pick(o.main, ['navy', 'pine', 'plum', 'ocean', 'ember', 'graphite'] as const),
    rings: pick(o.rings, ['bright', 'soft', 'warm'] as const),
    canvas: pick(o.canvas, ['cool', 'warm'] as const),
    dark: pick(o.dark, ['blue', 'black'] as const),
    evening: pick(o.evening, ['off', 'dark', 'grey'] as const),
    sky: typeof o.sky === 'boolean' ? o.sky : undefined,
    dayLine: typeof o.dayLine === 'boolean' ? o.dayLine : undefined,
    lively: typeof o.lively === 'boolean' ? o.lively : undefined,
  };
  return out;
}
