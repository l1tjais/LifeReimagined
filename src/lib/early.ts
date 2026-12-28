// Try new features early. New things can arrive marked "early": they only show when
// Settings > Try new things early is on, and each one can be switched off by itself.
// Turning an early feature off only hides it; anything it saved stays.
import type { AppData } from '../types';
export type { EarlySettings } from '../types';

export interface EarlyFeature {
  id: string;
  name: string;
  /** One line on what it does. */
  desc: string;
  /** Where to find it in the app. */
  where: string;
}

/**
 * Features you can try before they're finished. Add a new one here, then show it only where
 * `earlyOn(data, id)` is true. When it's ready for everyone, take it out of this list and the check.
 */
export const EARLY_FEATURES: EarlyFeature[] = [];

/** Is the main "try new things early" switch on? */
export const earlyEnabled = (data: AppData): boolean => data.settings.early?.on === true;

/** Should this early feature show? Only when the main switch is on and you haven't switched it off. */
export function earlyOn(data: AppData, id: string): boolean {
  const e = data.settings.early;
  return e?.on === true && e.off?.[id] !== true;
}
