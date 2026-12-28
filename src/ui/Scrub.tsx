import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { hapticTick } from '../lib/native';

// ==================== Slide a finger along a chart ====================
// Any row of days (bars, squares, a line) can be read one day at a time:
// slide a finger (or move the mouse) along it and a line above or below says
// what that day was. A light tick marks each new day.
//
// On a phone the page still scrolls up and down as normal: reading only starts
// when the finger moves sideways, or with a plain tap on one day.

type Mode = 'row' | 'grid';

interface ScrubOptions {
  /** How many days the chart shows. */
  count: number;
  /**
   * 'row' (default): days sit side by side at equal widths, so the day is found from
   * how far along the finger is. 'grid': each day is its own element with a
   * data-scrub="index" attribute (like the year squares).
   */
  mode?: Mode;
  /** For a chart with empty space at its sides: the share of the width before the first day and after the last. */
  inset?: [number, number];
  /** Index days run along at the edges of the space: a line chart's points sit on edges, bars sit in the middle of their slot. */
  points?: boolean;
  /** How long the last day stays shown after the finger lifts. */
  holdMs?: number;
}

export interface Scrub {
  /** The day being read, or null. */
  active: number | null;
  /** Spread on the element that holds the days. */
  bind: {
    ref: (el: HTMLElement | SVGSVGElement | null) => void;
    onPointerDown: (e: ReactPointerEvent) => void;
    onPointerMove: (e: ReactPointerEvent) => void;
    onPointerUp: (e: ReactPointerEvent) => void;
    onPointerCancel: (e: ReactPointerEvent) => void;
    onPointerLeave: (e: ReactPointerEvent) => void;
    style: CSSProperties;
  };
  clear: () => void;
}

const START_PX = 6;

export function useScrub({ count, mode = 'row', inset = [0, 0], points = false, holdMs = 4000 }: ScrubOptions): Scrub {
  const [active, setActive] = useState<number | null>(null);
  const el = useRef<HTMLElement | SVGSVGElement | null>(null);
  const activeRef = useRef<number | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; started: boolean; wasActive: number | null } | null>(null);
  const hold = useRef<number | null>(null);

  const stopHold = () => {
    if (hold.current !== null) {
      window.clearTimeout(hold.current);
      hold.current = null;
    }
  };
  useEffect(() => stopHold, []);
  // A chart that gets shorter (a new range) shouldn't keep reading a day that's gone.
  useEffect(() => {
    if (activeRef.current !== null && activeRef.current >= count) {
      activeRef.current = null;
      setActive(null);
    }
  }, [count]);

  const set = useCallback((i: number | null, tick = true) => {
    if (i === activeRef.current) return;
    activeRef.current = i;
    setActive(i);
    if (i !== null && tick) hapticTick();
  }, []);

  const clear = useCallback(() => {
    stopHold();
    set(null, false);
  }, [set]);

  const indexAt = (clientX: number, clientY: number): number | null => {
    if (count <= 0) return null;
    if (mode === 'grid') {
      const hit = document.elementFromPoint(clientX, clientY)?.closest('[data-scrub]');
      if (!hit || !el.current?.contains(hit)) return null;
      const n = Number(hit.getAttribute('data-scrub'));
      return Number.isFinite(n) ? n : null;
    }
    const rect = el.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    const left = rect.left + rect.width * inset[0];
    const width = rect.width * (1 - inset[0] - inset[1]);
    const f = (clientX - left) / Math.max(1, width);
    const i = points ? Math.round(f * (count - 1)) : Math.floor(f * count);
    return Math.max(0, Math.min(count - 1, i));
  };

  const release = () => {
    stopHold();
    if (holdMs > 0) hold.current = window.setTimeout(() => set(null, false), holdMs);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    stopHold();
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      set(indexAt(e.clientX, e.clientY));
      return;
    }
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, started: false, wasActive: activeRef.current };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') {
      stopHold();
      const i = indexAt(e.clientX, e.clientY);
      if (i !== null || mode === 'row') set(i);
      return;
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.started) {
      const dx = Math.abs(e.clientX - g.x);
      const dy = Math.abs(e.clientY - g.y);
      if (dx < START_PX || dx < dy) return;
      g.started = true;
      try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* fine without */ }
    }
    const i = indexAt(e.clientX, e.clientY);
    if (i !== null) set(i);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') return;
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== e.pointerId) return;
    if (!g.started) {
      // Moved but not sideways (a scroll the page didn't take): nothing to read.
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) return;
      // A tap: read that day, or put it away if it was already showing.
      const i = indexAt(e.clientX, e.clientY);
      if (i === null) return;
      if (i === g.wasActive) { clear(); return; }
      set(i);
    }
    release();
  };

  const onPointerCancel = () => {
    // The page took the gesture to scroll: leave things as they were.
    gesture.current = null;
    if (activeRef.current !== null) release();
  };

  const onPointerLeave = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') clear();
  };

  return {
    active,
    clear,
    bind: {
      ref: (node) => { el.current = node; },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      // Up and down still scroll the page; sideways is ours.
      style: { touchAction: 'pan-y', cursor: 'crosshair', userSelect: 'none', WebkitUserSelect: 'none' },
    },
  };
}

/**
 * The line that says what the day under the finger was. It keeps its height so the
 * card doesn't jump, and shows `idle` (a summary) when no day is being read.
 */
export function ScrubLine({
  text, idle, align = 'left', style,
}: {
  text: string | null;
  idle?: string;
  align?: 'left' | 'center' | 'right';
  style?: CSSProperties;
}) {
  const reduced = !!useReducedMotion();
  const shown = text ?? idle ?? '';
  return (
    <div
      aria-live="polite"
      style={{
        position: 'relative', minHeight: 18, fontSize: 12, lineHeight: '18px', textAlign: align,
        color: text ? 'var(--text)' : 'var(--text-muted)', fontWeight: text ? 500 : 400,
        overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
        ...style,
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={text ? 'on' : 'idle'}
          initial={reduced ? false : { opacity: 0, y: text ? 4 : -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.12 } }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {shown || '\u00a0'}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/** How a day looks while another day is being read: the others step back a little. */
export const scrubDim = (active: number | null, i: number): CSSProperties =>
  active === null ? { transition: 'opacity 120ms' } : { opacity: active === i ? 1 : 0.4, transition: 'opacity 120ms' };

const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day as people say it: "Today", "Yesterday", "Tuesday" this week, "Tue 9 Dec" before that. */
export function scrubDay(iso: string, today: string = isoToday()): string {
  if (iso === today) return 'Today';
  const d = new Date(iso + 'T12:00:00');
  const ago = Math.round((new Date(today + 'T12:00:00').getTime() - d.getTime()) / 86400000);
  if (ago === 1) return 'Yesterday';
  if (ago > 1 && ago < 7) return LONG_DAYS[d.getDay()];
  const yearNow = today.slice(0, 4);
  return `${LONG_DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}${iso.slice(0, 4) !== yearNow ? ` ${iso.slice(0, 4)}` : ''}`;
}

function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
