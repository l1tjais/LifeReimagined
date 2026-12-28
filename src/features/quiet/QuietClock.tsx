// Phone-free mornings and bedtimes: from bedtime until a little after you wake,
// opening the app shows only the time and one gentle line. One tap puts the
// phone down; the other lets you in for ten minutes, no questions asked.
import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Icon } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { openFold } from '../../ui/Fold';
import { hapticTap, isAndroidNative, minimizeApp, useAndroidBackButton } from '../../lib/native';
import type { AppData } from '../../types';
import { clockText, gentleLine, nightWindow, quietNow, quietSettings } from './quietLogic';
import { setClockInfo, useCharging, useKeepAwake } from '../../lib/calm';
import { StatusBar } from '@capacitor/status-bar';
import '../calm/calm.css';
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
  const charging = useCharging();
  const s = quietSettings(data);
  // The screen saver clock (Android) goes dim between the same bed and wake times.
  useEffect(() => { void setClockInfo({ bed: s.bed, wake: s.wake, line: gentleLine('bedside') }); }, [s.bed, s.wake]);
  if (!data.settings.onboarded || passUntil() > Date.now()) return null;
  // Charging at night: the dim bedside clock, even if phone-free times are off.
  if (charging && data.settings.bedsideClock !== false) {
    const until = nightWindow(s);
    if (until) return { kind: 'night', until, bedside: true };
  }
  return quietNow(s);
}

const firstSeen: Record<string, boolean> = {};
function isFirstTime(key: string): boolean {
  if (!(key in firstSeen)) {
    try {
      firstSeen[key] = localStorage.getItem(key) !== '1';
      localStorage.setItem(key, '1');
    } catch { firstSeen[key] = false; }
  }
  return firstSeen[key];
}

function letMeIn() {
  try { sessionStorage.setItem(PASS_KEY, String(Date.now() + PASS_MS)); } catch { /* private mode */ }
  window.dispatchEvent(new Event('lr:quiet-pass'));
}

export function QuietClock({ quiet, onSettings }: { quiet: QuietNow; onSettings: () => void }) {
  const reduced = !!useReducedMotion();
  const [now, setNow] = useState(() => new Date());
  // The first time it shows, say once what this is and where to change it.
  const [firstTime] = useState(() => isFirstTime(quiet.bedside ? SEEN_KEY + '-bedside' : SEEN_KEY));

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
  const bedside = !!quiet.bedside;
  useKeepAwake(bedside);
  // Bedside: the buttons fade after a few seconds (a tap brings them back),
  // the status bar hides, and the clock shifts a little each minute so nothing wears into the screen.
  const [resting, setResting] = useState(false);
  const restTimer = useRef(0);
  const stir = () => {
    if (!bedside) return;
    setResting(false);
    window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(() => setResting(true), 8000);
  };
  useEffect(() => {
    if (!bedside) return;
    stir();
    if (Capacitor.isNativePlatform()) void StatusBar.hide().catch(() => {});
    return () => {
      window.clearTimeout(restTimer.current);
      if (Capacitor.isNativePlatform()) void StatusBar.show().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bedside]);
  const minute = now.getHours() * 60 + now.getMinutes();
  const drift = bedside && !reduced
    ? `translate(${((minute * 37) % 25) - 12}px, ${((minute * 53) % 31) - 15}px)`
    : undefined;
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
      className={`lr-quiet ${morning ? 'is-morning' : 'is-night'}${bedside ? ' is-bedside' : ''}${resting ? ' is-resting' : ''}`}
      onPointerDown={stir}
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
        style={drift ? { transform: drift } : undefined}
        initial={reduced ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springSoft, delay: reduced ? 0 : 0.15 }}
      >
        <div className="lr-quiet-icon" aria-hidden="true">
          <Icon name={morning ? 'Sun' : 'MoonStars'} size={22} />
        </div>
        <p className="lr-quiet-time" aria-live="off">{clockText(now)}</p>
        <p className="lr-quiet-date">{date}</p>
        <p className="lr-quiet-line">{gentleLine(bedside ? 'bedside' : quiet.kind, now)}</p>
        {bedside && (
          <p className="lr-quiet-charging">
            <Icon name="Bolt" size={12} /> Charging · the screen stays on
          </p>
        )}
      </motion.div>

      <motion.div
        className="lr-quiet-foot"
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: bedside && resting ? 0 : 1 }}
        style={bedside && resting ? { pointerEvents: 'none' } : undefined}
        transition={{ duration: reduced ? 0.01 : 0.6, delay: reduced || resting ? 0 : 0.5 }}
      >
        {firstTime && (
          <p className="lr-quiet-new">
            {bedside
              ? 'New: while the phone charges at night, the app is a dim clock that stays on.'
              : `New: ${morning ? 'your first minutes after waking' : 'from bedtime until morning'}, the app is just a clock.`}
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
      {quiet && <QuietClock key={quiet.kind + (quiet.bedside ? '-bedside' : '')} quiet={quiet} onSettings={onSettings} />}
    </AnimatePresence>
  );
}
