import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

// Keeps the focus timer and the walk timer going when the app is closed.
// Both timers already work from a start or end time, so saving that time is
// enough: when the app opens again it picks up where it left off.
// On Android, a reminder fires when focus ends, and a walk shows a quiet
// "walk going" note in the notification shade until you finish it.

const FOCUS_KEY = 'lr-focus-timer';
const WALK_KEY = 'lr-walk-timer';
export const FOCUS_END_ID = 1401;
export const WALK_ONGOING_ID = 1402;

// A walk left running this long was almost surely forgotten, so it isn't brought back.
const WALK_FORGOTTEN_MS = 6 * 60 * 60 * 1000;

export type SavedFocus = { min: number; left: number; endAt: number | null; running: boolean; done: boolean };
export type SavedWalk = { startedAt: number; distanceKm: number };

const read = <T,>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* private mode */ }
};

// ---- Focus ----

/** The focus block from before the app closed, already moved on to now. */
export function loadFocus(now = Date.now()): SavedFocus | null {
  const f = read<SavedFocus>(FOCUS_KEY);
  if (!f || typeof f.min !== 'number' || f.min <= 0) return null;
  if (f.running && typeof f.endAt === 'number') {
    const left = Math.max(0, Math.ceil((f.endAt - now) / 1000));
    return left > 0 ? { ...f, left } : { ...f, left: 0, running: false, endAt: null, done: true };
  }
  if (f.done || (f.left > 0 && f.left < f.min * 60)) return f; // finished, or paused partway
  return null;
}

/** Remember a block that's running, paused partway or finished; forget an idle one. */
export function saveFocus(f: SavedFocus): void {
  const idle = !f.running && !f.done && f.left === f.min * 60;
  write(FOCUS_KEY, idle ? null : f);
}

async function canNotify(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') perm = await LocalNotifications.requestPermissions();
    return perm.display === 'granted';
  } catch {
    return false;
  }
}

let webFocusAlert: ReturnType<typeof setTimeout> | null = null;

/** Ask the phone to tell you when the block ends, even if the app is closed. */
export async function scheduleFocusEnd(endAt: number, minutes: number): Promise<void> {
  await cancelFocusEnd();
  if (endAt <= Date.now()) return;
  if (!(await canNotify())) return;
  const title = 'Focus done';
  const body = `Your ${minutes} minutes are up. Stand up, stretch, and log it when you're back.`;
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.schedule({
        notifications: [{ id: FOCUS_END_ID, title, body, schedule: { at: new Date(endAt), allowWhileIdle: true } }],
      });
    } catch { /* ignore */ }
    return;
  }
  // Desktop: only while the window is open, which is fine there.
  webFocusAlert = setTimeout(() => {
    webFocusAlert = null;
    try { new Notification(title, { body }); } catch { /* ignore */ }
  }, endAt - Date.now());
}

export async function cancelFocusEnd(): Promise<void> {
  if (webFocusAlert) { clearTimeout(webFocusAlert); webFocusAlert = null; }
  if (!Capacitor.isNativePlatform()) return;
  try { await LocalNotifications.cancel({ notifications: [{ id: FOCUS_END_ID }] }); } catch { /* ignore */ }
}

// ---- Walk ----

export function loadWalk(now = Date.now()): SavedWalk | null {
  const w = read<SavedWalk>(WALK_KEY);
  if (!w || typeof w.startedAt !== 'number' || w.startedAt > now) return null;
  if (now - w.startedAt > WALK_FORGOTTEN_MS) { write(WALK_KEY, null); return null; }
  return { startedAt: w.startedAt, distanceKm: Number(w.distanceKm) || 0 };
}

export function saveWalk(w: SavedWalk | null): void {
  write(WALK_KEY, w);
}

const hhmm = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** A quiet note in the notification shade while a walk is going. Android only. */
export async function showWalkOngoing(startedAt: number): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (!(await canNotify())) return;
  try {
    await LocalNotifications.schedule({
      notifications: [{
        id: WALK_ONGOING_ID,
        title: 'Walk going',
        body: `Started at ${hhmm(startedAt)}. Open the app to finish it.`,
        ongoing: true,
        autoCancel: false,
      }],
    });
  } catch { /* ignore */ }
}

export async function clearWalkOngoing(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try { await LocalNotifications.cancel({ notifications: [{ id: WALK_ONGOING_ID }] }); } catch { /* ignore */ }
}
