import type { AccentPalette } from '../types';

export interface PaletteMeta {
  id: AccentPalette;
  label: string;
  accent: string;
  secondary: string;
  mood: string;
}

export const PALETTES: PaletteMeta[] = [
  { id: 'midnight', label: 'Midnight', accent: '#0a84ff', secondary: '#30d158', mood: 'True black, bright rings' },
  { id: 'paper', label: 'Paper', accent: '#b4583f', secondary: '#e9e1d2', mood: 'Warm paper, dark ink' },
  { id: 'dawn', label: 'Dawn to dusk', accent: '#e07a4f', secondary: '#5b55d6', mood: 'Shifts with the time of day' },
  { id: 'custom', label: 'Your color', accent: '#ff375f', secondary: '#1c1c1e', mood: 'Pick one color' },
];

export const DEFAULT_PALETTE: AccentPalette = 'midnight';
export const DEFAULT_CUSTOM_ACCENT = '#ff375f';
export const CUSTOM_SWATCHES = ['#ff375f', '#ff9f0a', '#30d158', '#00c7be', '#0a84ff', '#5e5ce6', '#bf5af2', '#a2845e'];

/** Older saves used Horizon, Forest Dawn, Dusk Violet or Warm Ember. They all land on Midnight. */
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
export function canvasColor(palette: AccentPalette, dark: boolean, daypart: 'morning' | 'afternoon' | 'night'): string {
  if (palette === 'paper') return dark ? '#191714' : '#f4efe6';
  if (palette === 'dawn') {
    const map = { light: { morning: '#fbf0e4', afternoon: '#eef3f7', night: '#e8e8f3' }, dark: { morning: '#1a1310', afternoon: '#0e1620', night: '#090b1a' } };
    return map[dark ? 'dark' : 'light'][daypart];
  }
  return dark ? '#000000' : '#f2f2f7';
}
