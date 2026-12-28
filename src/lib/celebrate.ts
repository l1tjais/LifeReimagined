// Remembers which rings have already had their little celebration today, so a ring bursts
// once when it closes, even if you closed it on another screen and only see it later on Today.
// Kept on this phone only (it is just a "seen" mark, not your data), and it starts fresh each day.
import { todayISO } from './date';
import { hapticRing, hapticWin } from './native';

const KEY = 'lr-celebrated-v1';

interface Seen { day: string; keys: string[] }

function read(): Seen {
  const day = todayISO();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Seen;
      if (s && s.day === day && Array.isArray(s.keys)) return s;
    }
  } catch {
    // ignore
  }
  return { day, keys: [] };
}

function write(s: Seen): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** True if this ring has not celebrated yet today. */
export function notCelebrated(key: string): boolean {
  return !read().keys.includes(key);
}

/** Mark a ring as celebrated today. Returns false if it already was (another copy of the same ring got there first). */
export function markCelebrated(key: string): boolean {
  const s = read();
  if (s.keys.includes(key)) return false;
  s.keys.push(key);
  write(s);
  return true;
}

/** The ring opened again (an undo), so closing it again gets its celebration back. */
export function forgetCelebrated(key: string): void {
  const s = read();
  if (!s.keys.includes(key)) return;
  s.keys = s.keys.filter((k) => k !== key);
  write(s);
}

// Rings that close at nearly the same moment share one sound: the bell for a ring,
// or the bigger "win" when that was the last open ring in its group.
let pending: { win: boolean } | null = null;

export function cheer(win: boolean): void {
  if (pending) { pending.win = pending.win || win; return; }
  pending = { win };
  window.setTimeout(() => {
    const p = pending;
    pending = null;
    if (!p) return;
    if (p.win) hapticWin(); else hapticRing();
  }, 40);
}

/**
 * True when the element is really in view: on screen, the app in front, and nothing (like the
 * opening animation or a sheet) covering its middle. A ring waits until you can see it to celebrate.
 */
export function inView(el: Element | null): boolean {
  if (!el || document.hidden) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  return !!hit && (el.contains(hit) || hit.contains(el));
}

/**
 * Calls `go` once the element is in view, checking first after `firstMs` (so it lands as a ring
 * finishes filling) and then every so often. Returns a stop function.
 */
export function whenInView(get: () => Element | null, firstMs: number, go: () => void): () => void {
  let t = 0;
  const check = () => {
    if (inView(get())) go();
    else t = window.setTimeout(check, 300);
  };
  t = window.setTimeout(check, firstMs);
  return () => window.clearTimeout(t);
}
