// The focus screen: black, with one soft circle that breathes in for four
// seconds, holds for one, and breathes out for six. The time left sits small
// underneath. The buttons fade away after a few seconds; a tap brings them back.
// The screen stays on, the status bar hides, and Back leaves (the block keeps going).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { StatusBar } from '@capacitor/status-bar';
import { Capacitor } from '@capacitor/core';
import { hapticTap, useAndroidBackButton } from '../../lib/native';
import { useKeepAwake } from '../../lib/calm';
import './calm.css';

const IN_MS = 4000;
const HOLD_MS = 1000;
const OUT_MS = 6000;
const CYCLE = IN_MS + HOLD_MS + OUT_MS;
const CONTROLS_MS = 5000;
const BREATH_KEY = 'lr-focus-breath';

type Phase = 'in' | 'hold' | 'out';

/** Where in the breath we are: phase, and how open the circle is (0 small, 1 full). */
export function breathAt(ms: number): { phase: Phase; open: number } {
  const t = ((ms % CYCLE) + CYCLE) % CYCLE;
  const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2;
  if (t < IN_MS) return { phase: 'in', open: ease(t / IN_MS) };
  if (t < IN_MS + HOLD_MS) return { phase: 'hold', open: 1 };
  return { phase: 'out', open: 1 - ease((t - IN_MS - HOLD_MS) / OUT_MS) };
}

const PHASE_TEXT: Record<Phase, string> = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out' };

const readBreath = (): boolean => {
  try { return localStorage.getItem(BREATH_KEY) !== 'off'; } catch { return true; }
};

export interface FocusScreenProps {
  minutes: number;
  left: number; // seconds
  running: boolean;
  done: boolean;
  onPauseToggle: () => void;
  onFinish: () => void; // save what's done and stop
  onLog: () => void; // log a finished block
  onClose: () => void; // leave the screen; the block keeps going
}

function FocusScreenInner({ minutes, left, running, done, onPauseToggle, onFinish, onLog, onClose }: FocusScreenProps) {
  const reduced = !!useReducedMotion();
  const [breathOn, setBreathOn] = useState(readBreath);
  const [controls, setControls] = useState(true);
  const [phase, setPhase] = useState<Phase>('in');
  const circle = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number>(0);
  const moving = breathOn && running && !done;

  useKeepAwake(true);

  // Hide the status bar while the screen shows.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.hide().catch(() => {});
    return () => { void StatusBar.show().catch(() => {}); };
  }, []);

  // The buttons step back after a few quiet seconds.
  const wake = () => {
    setControls(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControls(false), CONTROLS_MS);
  };
  useEffect(() => {
    if (done || !running) { setControls(true); window.clearTimeout(hideTimer.current); return; }
    wake();
    return () => window.clearTimeout(hideTimer.current);
  }, [running, done]);

  // The breath: one clock drives both the circle and its words, so they never drift apart.
  useEffect(() => {
    const el = circle.current;
    if (!el) return;
    if (!moving || reduced) {
      el.style.setProperty('--open', reduced && moving ? '0.7' : '0.45');
      return;
    }
    const start = performance.now();
    let raf = 0;
    let last: Phase | null = null;
    const frame = (now: number) => {
      const b = breathAt(now - start);
      el.style.setProperty('--open', b.open.toFixed(4));
      if (b.phase !== last) { last = b.phase; setPhase(b.phase); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [moving, reduced]);

  useAndroidBackButton(() => { onClose(); return true; }, true);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const toggleBreath = () => {
    hapticTap();
    const next = !breathOn;
    setBreathOn(next);
    try { localStorage.setItem(BREATH_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
    wake();
  };

  const mm = Math.floor(left / 60);
  const ss = left % 60;
  const progress = minutes > 0 ? 1 - left / (minutes * 60) : 0;
  const R = 150;
  const C = 2 * Math.PI * R;

  const word = done
    ? 'Done'
    : !running
      ? 'Paused'
      : !breathOn
        ? ''
        : reduced
          ? 'Breathe slowly'
          : PHASE_TEXT[phase];

  return (
    <motion.div
      className={`lr-focus ${controls ? 'show-controls' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Focus screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.01 : 0.5 }}
      onPointerDown={wake}
    >
      <div className="lr-focus-stage">
        <svg className="lr-focus-ring" viewBox="0 0 320 320" aria-hidden="true">
          <circle cx="160" cy="160" r={R} className="lr-focus-ring-track" />
          <circle
            cx="160" cy="160" r={R}
            className="lr-focus-ring-fill"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - Math.min(1, Math.max(0, progress)))}
          />
        </svg>
        <div ref={circle} className={`lr-focus-breath ${breathOn && !done ? '' : 'is-still'}`} aria-hidden="true" />
        <p className="lr-focus-word" aria-live="polite">{word}</p>
      </div>

      <p className="lr-focus-time num">
        {done ? `${minutes} minutes, done` : `${mm}:${String(ss).padStart(2, '0')}`}
      </p>
      {done && (
        <p className="lr-focus-after">You stayed with it. Stand up, look far away, drink some water.</p>
      )}

      <AnimatePresence>
        {(controls || done) && (
          <motion.div
            className="lr-focus-controls"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.4 }}
          >
            <div className="lr-focus-row">
              {done ? (
                <button type="button" className="press lr-focus-main" onClick={() => { hapticTap(); onLog(); }}>Log it</button>
              ) : (
                <>
                  <button type="button" className="press lr-focus-alt" onClick={() => { hapticTap(); onPauseToggle(); }}>
                    {running ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" className="press lr-focus-main" onClick={() => { hapticTap(); onFinish(); }}>
                    Finish and save
                  </button>
                </>
              )}
            </div>
            <div className="lr-focus-row lr-focus-small">
              {!done && (
                <button type="button" onClick={toggleBreath}>
                  {breathOn ? 'Stop the breathing' : 'Breathe with the circle'}
                </button>
              )}
              <button type="button" onClick={() => { hapticTap(); onClose(); }}>
                {done ? 'Close' : 'Leave this screen'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Drawn once on the Mind screen; fades in and out. */
export function FocusScreen(props: FocusScreenProps & { open: boolean }) {
  const { open, ...rest } = props;
  // Drawn on the page itself, above the tab bar and buttons, not inside the moving Mind screen.
  return createPortal(<AnimatePresence>{open && <FocusScreenInner key="focus" {...rest} />}</AnimatePresence>, document.body);
}

// A block started from Today opens the focus screen once Mind shows (or right away, if it's open).
let openNext = false;
export const requestFocusScreen = () => {
  openNext = true;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('lr:focus-screen'));
};
export const takeFocusScreenRequest = (): boolean => { const v = openNext; openNext = false; return v; };
