// Bridge to "the pause" on Android: the native side notices when an app you
// picked opens and brings this app forward; this file asks it for status,
// lists apps, saves your choice and opens the app again when you decide to.
// On Windows and the web none of this exists, and every call quietly does nothing.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface PauseTrigger {
  pkg: string;
  label: string;
  mode: 'open' | 'timeup';
  at: number;
}

export interface PauseStatus {
  usageAccess: boolean;
  showOnTop: boolean;
  notifications: boolean;
  batteryUnrestricted: boolean;
  running: boolean;
  enabled: boolean;
}

export interface PhoneApp {
  pkg: string;
  label: string;
  game: boolean;
  icon?: string | null;
}

interface PauseGuardPlugin {
  takePending(): Promise<{ pause?: PauseTrigger }>;
  status(): Promise<PauseStatus>;
  openUsageAccess(): Promise<void>;
  openShowOnTop(): Promise<void>;
  openAppSettings(): Promise<void>;
  listApps(): Promise<{ apps: PhoneApp[] }>;
  configure(opts: { enabled: boolean; packages: string[] }): Promise<void>;
  allow(opts: { pkg: string; minutes: number; timer?: boolean }): Promise<void>;
  openApp(opts: { pkg: string }): Promise<void>;
  screenTime(opts: { days: number }): Promise<{ days: { date: string; minutes: number }[] }>;
  addListener(event: 'pause', fn: (t: PauseTrigger) => void): Promise<PluginListenerHandle>;
}

const PauseGuard = registerPlugin<PauseGuardPlugin>('PauseGuard');

/** True only in an Android build that has the pause built in. */
export function pauseAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PauseGuard');
}

export async function pauseStatus(): Promise<PauseStatus | null> {
  if (!pauseAvailable()) return null;
  try { return await PauseGuard.status(); } catch { return null; }
}

export async function listPhoneApps(): Promise<PhoneApp[]> {
  if (!pauseAvailable()) return [];
  try {
    const { apps } = await PauseGuard.listApps();
    return apps.slice().sort((a, b) => Number(b.game) - Number(a.game) || a.label.localeCompare(b.label));
  } catch {
    return [];
  }
}

export async function configurePause(enabled: boolean, packages: string[]): Promise<void> {
  if (!pauseAvailable()) return;
  try { await PauseGuard.configure({ enabled, packages }); } catch { /* ignore */ }
}

export async function openUsageAccess(): Promise<void> {
  if (pauseAvailable()) await PauseGuard.openUsageAccess().catch(() => {});
}
export async function openShowOnTop(): Promise<void> {
  if (pauseAvailable()) await PauseGuard.openShowOnTop().catch(() => {});
}
export async function openAppSettings(): Promise<void> {
  if (pauseAvailable()) await PauseGuard.openAppSettings().catch(() => {});
}

/**
 * Leaves the app alone for `minutes`, then opens it. With `timer`, the pause
 * comes back when the time is up, even if you're still in the app.
 */
export async function letMeIn(pkg: string, minutes: number, timer = false): Promise<boolean> {
  if (!pauseAvailable()) return false;
  try {
    await PauseGuard.allow({ pkg, minutes, timer });
    await PauseGuard.openApp({ pkg });
    return true;
  } catch {
    return false;
  }
}

/** Calls `fn` whenever a picked app was opened (or its play time ran out). */
export function onPauseTrigger(fn: (t: PauseTrigger) => void): () => void {
  if (!pauseAvailable()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let stopped = false;
  void PauseGuard.addListener('pause', (t) => fn(t)).then((h) => {
    if (stopped) void h.remove(); else handle = h;
  });
  // The app may have been started by the pause itself.
  void PauseGuard.takePending().then((r) => { if (r.pause && !stopped) fn(r.pause); }).catch(() => {});
  return () => { stopped = true; void handle?.remove(); };
}

/**
 * Minutes on screen for each of the last `days` days (oldest first), counted
 * the way Android's Digital Wellbeing does. Null when this isn't an Android
 * build that can do it, or usage access is off.
 */
export async function phoneScreenTime(days = 7): Promise<{ date: string; minutes: number }[] | null> {
  if (!pauseAvailable()) return null;
  try {
    const r = await PauseGuard.screenTime({ days });
    return Array.isArray(r.days) ? r.days : null;
  } catch {
    return null;
  }
}
