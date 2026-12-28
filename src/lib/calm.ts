// The phone side of the calm screens: is it charging, keep the screen on,
// the changing app icon, and the screen saver clock. Every call is safe on
// a phone that has an older app (before 0.3.4) and on the PC, where it does
// what it can with the browser or nothing at all.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { isAndroidNative } from './native';

export type AppIconName = 'default' | 'winter' | 'spring' | 'summer' | 'autumn' | 'pine' | 'coral' | 'dusk' | 'sand' | 'teal';

interface CalmPlugin {
  isCharging(): Promise<{ charging: boolean }>;
  keepAwake(opts: { on: boolean }): Promise<void>;
  setAppIcon(opts: { icon: AppIconName }): Promise<{ current: AppIconName; wanted: AppIconName }>;
  getAppIcon(): Promise<{ current: AppIconName }>;
  setClockInfo(opts: { bed?: string; wake?: string; line?: string }): Promise<void>;
  openScreenSaverSettings(): Promise<void>;
  addListener(event: 'chargingChange', cb: (e: { charging: boolean }) => void): Promise<PluginListenerHandle>;
}

const Calm = registerPlugin<CalmPlugin>('Calm');

/** Older app builds don't have the plugin yet. */
const hasCalm = () => isAndroidNative() && Capacitor.isPluginAvailable('Calm');

// ---------- Charging ----------

type BatteryLike = { charging: boolean; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void };

/** True while the phone is plugged in. False where that can't be known. */
export function useCharging(): boolean {
  const [charging, setCharging] = useState(false);
  useEffect(() => {
    let alive = true;
    const cleanups: (() => void)[] = [];
    if (hasCalm()) {
      const check = () => { Calm.isCharging().then((r) => { if (alive) setCharging(!!r.charging); }).catch(() => {}); };
      check();
      const onVis = () => { if (document.visibilityState === 'visible') check(); };
      document.addEventListener('visibilitychange', onVis);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
      Calm.addListener('chargingChange', (e) => { if (alive) setCharging(!!e.charging); })
        .then((h) => { if (alive) cleanups.push(() => { void h.remove(); }); else void h.remove(); })
        .catch(() => {});
    } else {
      const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
      if (typeof nav.getBattery === 'function') {
        nav.getBattery().then((b) => {
          if (!alive) return;
          const on = () => setCharging(!!b.charging);
          on();
          b.addEventListener('chargingchange', on);
          cleanups.push(() => b.removeEventListener('chargingchange', on));
        }).catch(() => {});
      }
    }
    return () => { alive = false; cleanups.forEach((f) => f()); };
  }, []);
  return charging;
}

// ---------- Keep the screen on ----------

let awakeCount = 0;
let wakeLock: { release: () => Promise<void> } | null = null;

async function applyAwake(): Promise<void> {
  const on = awakeCount > 0;
  if (hasCalm()) {
    try { await Calm.keepAwake({ on }); } catch { /* ignore */ }
    return;
  }
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
  try {
    if (on && !wakeLock && nav.wakeLock && document.visibilityState === 'visible') wakeLock = await nav.wakeLock.request('screen');
    if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release(); }
  } catch { wakeLock = null; }
}

/** Keeps the screen from going dark while `on` is true (the focus screen, the bedside clock). */
export function useKeepAwake(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    awakeCount += 1;
    void applyAwake();
    // A browser lets go of the lock when you switch away; take it again on return.
    const onVis = () => { if (document.visibilityState === 'visible') { wakeLock = null; void applyAwake(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      awakeCount = Math.max(0, awakeCount - 1);
      void applyAwake();
    };
  }, [on]);
}

// ---------- App icon ----------

/** Can this phone change the app icon? (Android with the 0.3.4 app or newer.) */
export const canChangeIcon = (): boolean => hasCalm();

/** Ask for an icon. It changes the next time the app goes out of sight. */
export async function setAppIcon(icon: AppIconName): Promise<void> {
  if (!hasCalm()) return;
  try { await Calm.setAppIcon({ icon }); } catch { /* ignore */ }
}

// ---------- The screen saver clock ----------

/** Can this phone show the calm clock as its screen saver? */
export const hasScreenSaverClock = (): boolean => hasCalm();

export async function setClockInfo(info: { bed: string; wake: string; line?: string }): Promise<void> {
  if (!hasCalm()) return;
  try { await Calm.setClockInfo(info); } catch { /* ignore */ }
}

export async function openScreenSaverSettings(): Promise<boolean> {
  if (!hasCalm()) return false;
  try { await Calm.openScreenSaverSettings(); return true; } catch { return false; }
}
