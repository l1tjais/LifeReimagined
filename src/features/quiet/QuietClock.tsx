// Phone-free mornings and bedtimes: from bedtime until a little after you wake,
// opening the app shows only the time and one gentle line. One tap puts the
// phone down; the other lets you in for ten minutes, no questions asked.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Icon } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { openFold } from '../../ui/Fold';
import { hapticTap, isAndroidNative, minimizeApp, useAndroidBackButton } from '../../lib/native';
import type { AppData } from '../../types';
import { clockText, gentleLine, quietNow, quietSettings } from './quietLogic';
import type { QuietNow } from './quietLogic';
import './quiet.css';

const PASS_MS = 10 * 60_000;
const PASS_KEY = 'lr-quiet-pass';
const SEEN_KEY = 'lr-quiet-seen';

const passUntil = (): number => {
  try { return Number(sessionStorage.getItem(PASS_KEY) ?? 0); } catch { return 0; }
};

/** Is the clock in charge right now? Other full screens (wind-down, enough, the tour) step aside for it. */
export function useQuietTime(data: AppData): QuietNow | null {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((x) => x + 1);
    const iv = window.setInterval(bump, 15_000);
    const onVis = () => { if (document.visibilityState === 'visible') bump(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('lr:quiet-pass', bump);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('lr:quiet-pass', bump);
    };
  }, []);
  void tick;
  if (!data.settings.onboarded) return null;
  const q = quietNow(quietSettings(data));
  if (!q || passUntil() > Date.now()) return null;
  return q;
}

let firstSeen: boolean | null = null;
function isFirstTime(): boolean {
  if (firstSeen === null) {
    try {
      firstSeen = localStorage.getItem(SEEN_KEY) !== '1';
      localStorage.setItem(SEEN_KEY, '1');
    } catch { firstSeen = false; }
  }
  return firstSeen;
}

function letMeIn() {
  try { sessionStorage.setItem(PASS_KEY, String(Date.now() + PASS_MS)); } catch { /* private mode */ }
  window.dispatchEvent(new Event('lr:quiet-pass'));
}

export function QuietClock({ quiet, onSettings }: { quiet: QuietNow; onSettings: () => void }) {
  const reduced = !!useReducedMotion();
  const [now, setNow] = useState(() => new Date());
  // The first time it shows, say once what this is and where to change it.
  const [firstTime] = useState(isFirstTime);

  useEffect(() => {
    // Tick on the minute, so the clock never lags behind the phone's.
    let iv = 0;
    const first = window.setTimeout(() => {
      setNow(new Date());
      iv = window.setInterval(() => setNow(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000) + 50);
    const onVis = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearTimeout(first); window.clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  const morning = quiet.kind === 'morning';
  const putDown = () => {
    hapticTap();
    if (isAndroidNative()) minimizeApp();
    else letMeIn();
  };
  const quick = () => { hapticTap(); letMeIn(); };
  const change = () => {
    hapticTap();
    letMeIn();
    onSettings();
    openFold('set-quiet');
  };
  useAndroidBackButton(() => { putDown(); return true; }, true);

  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <motion.div
      className={`lr-quiet ${morning ? 'is-morning' : 'is-night'}`}
      role="dialog"
      aria-modal="true"
      aria-label={morning ? 'Phone-free morning' : 'Phone-free night'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.01 : 0.6 }}
    >
      <motion.div
        className="lr-quiet-in"
        initial={reduced ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springSoft, delay: reduced ? 0 : 0.15 }}
      >
        <div className="lr-quiet-icon" aria-hidden="true">
          <Icon name={morning ? 'Sun' : 'MoonStars'} size={22} />
        </div>
        <p className="lr-quiet-time" aria-live="off">{clockText(now)}</p>
        <p className="lr-quiet-date">{date}</p>
        <p className="lr-quiet-line">{gentleLine(quiet.kind, now)}</p>
      </motion.div>

      <motion.div
        className="lr-quiet-foot"
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0.01 : 0.6, delay: reduced ? 0 : 0.5 }}
      >
        {firstTime && (
          <p className="lr-quiet-new">
            New: {morning ? 'your first minutes after waking' : 'from bedtime until morning'}, the app is just a clock.
          </p>
        )}
        <button type="button" className="press lr-quiet-main" onClick={putDown}>
          {isAndroidNative() ? 'Put the phone down' : morning ? 'Close for now' : 'Close for tonight'}
        </button>
        <button type="button" className="press lr-quiet-alt" onClick={quick}>
          I need one quick thing
        </button>
        <button type="button" className="lr-quiet-hint" onClick={change}>
          Back at {clockText(quiet.until)} · Change times
        </button>
      </motion.div>
    </motion.div>
  );
}

/** Drawn once in App: fades in and out as phone-free times start and end. */
export function QuietClockHost({ quiet, onSettings }: { quiet: QuietNow | null; onSettings: () => void }) {
  return (
    <AnimatePresence>
      {quiet && <QuietClock key={quiet.kind} quiet={quiet} onSettings={onSettings} />}
    </AnimatePresence>
  );
}
