import type { AccentPalette } from '../types';

export interface PaletteMeta {
  id: AccentPalette;
  label: string;
  accent: string;
  secondary: string;
  mood: string;
}

export const PALETTES: PaletteMeta[] = [
  { id: 'horizon', label: 'Horizon', accent: '#4c6ef5', secondary: '#cf8238', mood: 'Calm indigo & dawn gold' },
  { id: 'forest', label: 'Forest Dawn', accent: '#2c8c68', secondary: '#d07c45', mood: 'Emerald sage & warm earth' },
  { id: 'violet', label: 'Dusk Violet', accent: '#6f52e8', secondary: '#df7668', mood: 'Twilight violet & apricot' },
  { id: 'ember', label: 'Warm Ember', accent: '#d4603c', secondary: '#368594', mood: 'Terracotta coral & teal' },
];
