import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { Icon } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { hapticTap, isAndroidNative, minimizeApp, useAndroidBackButton } from '../../lib/native';
import { bigThingToday } from './BigThing';

const SNOOZE_MS = 10 * 60_000;
const snoozeKey = () => `lr-enough-snooze-${todayISO()}`;
const snoozedUntil = (): number => {
  try { return Number(sessionStorage.getItem(snoozeKey()) ?? 0); } catch { return 0; }
};

/** True once you've closed the day: Today then stops offering more to do. */
export function daySealedToday(seals: { date: string }[]): boolean {
  const t = todayISO();
  return seals.some((s) => s.date === t);
}

// ---------- That's enough for today ----------
// Once the day is sealed, opening the app shows this instead of more things
// to do. One tap puts the phone down; the other lets you in for ten minutes.
export function EnoughScreen() {
  const { data } = useStore();
  const reduced = !!useReducedMotion();
  const seal = data.seals.find((s) => s.date === todayISO());
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);

  // Let the seal finish its own little celebration before the screen comes up.
  useEffect(() => {
    if (!seal) { setReady(false); return; }
    const age = Date.now() - new Date(seal.sealedAt).getTime();
    const wait = age < 4000 ? 1600 : 0;
    const id = window.setTimeout(() => setReady(true), wait);
    return () => window.clearTimeout(id);
  }, [seal?.sealedAt]);

  // Re-check now and then, so it comes back after a snooze or when the app returns.
  useEffect(() => {
    const iv = window.setInterval(() => setTick((x) => x + 1), 30_000);
    const onVis = () => { if (document.visibilityState === 'visible') setTick((x) => x + 1); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  void tick;
  const show = !!seal && ready && snoozedUntil() < Date.now();
  const big = bigThingToday(data);

  const snooze = () => {
    hapticTap();
    try { sessionStorage.setItem(snoozeKey(), String(Date.now() + SNOOZE_MS)); } catch { /* private mode */ }
    setTick((x) => x + 1);
  };
  const putDown = () => {
    hapticTap();
    if (isAndroidNative()) minimizeApp();
    else snooze();
  };
  useAndroidBackButton(() => { putDown(); return true; }, show);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="lr-enough"
          role="dialog"
          aria-modal="true"
          aria-label="That's enough for today"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.5 }}
        >
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...springSoft, delay: reduced ? 0 : 0.15 }}
            className="lr-enough-in"
          >
            <motion.div
              className="lr-enough-moon"
              animate={reduced ? undefined : { scale: [1, 1.06, 1] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Icon name="MoonStars" size={34} />
            </motion.div>
            <h2 className="lr-enough-title">That’s enough for today.</h2>
            {seal?.summary && <p className="lr-enough-sum">{seal.summary}</p>}
            {big?.doneAt && <p className="lr-enough-sum">And you did the big one: {big.text}.</p>}
            <p className="lr-enough-body">
              Nothing here needs you until tomorrow.<br />Put the phone down and go be somewhere.
            </p>
            <div className="lr-enough-actions">
              <button type="button" className="press lr-enough-main" onClick={putDown}>
                {isAndroidNative() ? 'Put the phone down' : 'Close for tonight'}
              </button>
              <button type="button" className="press lr-enough-alt" onClick={snooze}>
                I need one quick thing
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
