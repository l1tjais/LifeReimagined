// The focus timer: pick a block, put the phone face down, and on the phone a black
// breathing screen takes over. Lives on Mind (it used to sit on Life).
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Icon, Ring } from '../../ui/bits';
import { StaggerItem, springBouncy } from '../../ui/motion';
import { useFocusIgnition } from '../automations/Automations';
import { cancelFocusEnd, loadFocus, saveFocus, scheduleFocusEnd } from '../life/timerKeep';
import { FocusScreen, requestFocusScreen, takeFocusScreenRequest } from '../calm/FocusScreen';
import { isAndroidNative } from '../../lib/native';

const PRESETS = [
  { min: 25, label: 'Pomodoro', note: 'Classic deep-work block.' },
  { min: 45, label: 'Deep work', note: 'Longer stretch, deeper focus.' },
  { min: 5, label: 'Breather', note: 'A short mindful pause.' },
];

// ---- Focus timer store (module-level, so a running block survives tab switches) ----
// The remaining time is always derived from a deadline timestamp, never by
// counting interval ticks — background tabs throttle timers, deadlines don't.
type FocusTimer = { min: number; left: number; endAt: number | null; running: boolean; done: boolean };
// A block from before the app was closed comes back (finished, if its time ran out meanwhile).
let focusTimer: FocusTimer = loadFocus() ?? { min: 25, left: 25 * 60, endAt: null, running: false, done: false };
const focusSubs = new Set<() => void>();
let focusTick: ReturnType<typeof setInterval> | null = null;

const emitFocus = () => { focusSubs.forEach((f) => f()); };
const focusSet = (patch: Partial<FocusTimer>) => {
  const before = focusTimer;
  focusTimer = { ...focusTimer, ...patch };
  emitFocus();
  // Save it, so it survives Android closing the app.
  if ('running' in patch || 'endAt' in patch || 'done' in patch || 'min' in patch) {
    saveFocus(focusTimer);
    // The "focus done" alert follows the deadline: set on start or resume, dropped on pause or stop.
    if (focusTimer.running && focusTimer.endAt !== null) {
      if (focusTimer.endAt !== before.endAt) void scheduleFocusEnd(focusTimer.endAt, focusTimer.min);
    } else if (!focusTimer.done) {
      void cancelFocusEnd();
    }
  }
};
const stopFocusTick = () => { if (focusTick) { clearInterval(focusTick); focusTick = null; } };
const startFocusTick = () => { if (!focusTick) focusTick = setInterval(syncFocus, 500); };

export function startFocusPreset(minutes: number): void {
  stopFocusTick();
  focusSet({
    min: minutes,
    left: minutes * 60,
    endAt: Date.now() + minutes * 60 * 1000,
    running: true,
    done: false,
  });
  startFocusTick();
  if (focusScreenFirst()) requestFocusScreen();
}

/** On the phone a block starts on the black focus screen; on the PC it stays on the card. */
const focusScreenFirst = () => isAndroidNative() || (typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches);

function syncFocus() {
  if (!focusTimer.running || focusTimer.endAt === null) return;
  const left = Math.max(0, Math.ceil((focusTimer.endAt - Date.now()) / 1000));
  if (left <= 0) {
    stopFocusTick();
    focusSet({ left: 0, running: false, endAt: null, done: true });
  } else if (left !== focusTimer.left) {
    focusSet({ left });
  }
}

const subscribeFocus = (cb: () => void) => { focusSubs.add(cb); return () => { focusSubs.delete(cb); }; };
const getFocusSnapshot = () => focusTimer;
function useFocusTimer(): FocusTimer {
  return useSyncExternalStore(subscribeFocus, getFocusSnapshot);
}
if (focusTimer.running) startFocusTick();

export function FocusTimerCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const ignite = useFocusIgnition();
  const t = todayISO();
  // ---- Focus timer state (lives in the module-level store above) ----
  const ft = useFocusTimer();
  const focusMin = ft.min;
  const focusLeft = ft.left;
  const running = ft.running;
  const focusDone = ft.done;
  const paused = !running && !focusDone && focusLeft > 0 && focusLeft < focusMin * 60;
  // The focus screen opens by itself when a block starts on the phone.
  const [zen, setZen] = useState(takeFocusScreenRequest);
  // A block started from another screen (Today, I'm bored) opens the focus screen here too.
  useEffect(() => {
    const onAsk = () => { if (takeFocusScreenRequest()) setZen(true); };
    window.addEventListener('lr:focus-screen', onAsk);
    return () => window.removeEventListener('lr:focus-screen', onAsk);
  }, []);
  const focusToday = data.focusSessions.filter((f) => f.date === t);
  const focusMinToday = focusToday.reduce((s, f) => s + f.minutes, 0);

  // Gentle title update so it works even when tabbed away
  useEffect(() => {
    if (running) {
      const m = Math.floor(focusLeft / 60);
      const s = focusLeft % 60;
      document.title = `${m}:${String(s).padStart(2, '0')} — LifeReimagined`;
    } else {
      document.title = 'LifeReimagined';
    }
  }, [running, focusLeft]);
  // Never leave a frozen countdown in the window title when leaving the tab.
  useEffect(() => () => { document.title = 'LifeReimagined'; }, []);

  const startFocus = (min: number) => {
    focusSet({ min, left: min * 60, endAt: Date.now() + min * 60000, running: true, done: false });
    startFocusTick();
    if (focusScreenFirst()) setZen(true);
    else toast(`${min} minutes. Go.`);
  };

  // Pause / resume without losing the remaining time.
  const togglePause = () => {
    if (focusTimer.running) {
      syncFocus();
      if (focusTimer.done) return;
      stopFocusTick();
      focusSet({ running: false, endAt: null, left: focusTimer.left });
    } else if (!focusTimer.done && focusTimer.left > 0) {
      focusSet({ running: true, endAt: Date.now() + focusTimer.left * 1000 });
      startFocusTick();
    }
  };

  const stopFocus = (save: boolean) => {
    syncFocus();
    const left = focusTimer.left;
    const min = focusTimer.min;
    stopFocusTick();
    focusSet({ running: false, endAt: null, done: false, left: min * 60 });
    setZen(false);
    if (save && min * 60 - left >= 60) {
      const done = Math.round((min * 60 - left) / 60);
      update((d) => { d.focusSessions.push({ id: uid(), date: t, minutes: done, kind: 'deep' }); });
      toast(`${done} min of focus logged`);
      ignite(); // automation: suggest an energy check-in while it's fresh
    }
  };

  // "Log it" on the completion card. The guard makes a double-click log once.
  const logDone = () => {
    if (!focusTimer.done) return;
    const min = focusTimer.min;
    focusSet({ running: false, endAt: null, done: false, left: min * 60 });
    update((d) => { d.focusSessions.push({ id: uid(), date: t, minutes: min, kind: 'deep' }); });
    toast(`${min} min of focus logged`);
    ignite();
  };

  const mm = Math.floor(focusLeft / 60);
  const ss = focusLeft % 60;
  const progress = 1 - focusLeft / (focusMin * 60);

  return (
    <>
              <StaggerItem>
                <Card style={{ padding: 24, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
                  {!running && !focusDone && !paused && (
                    <>
                      <Ring value={0} size={120} stroke={8}>
                        <div>
                          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Ready when</p>
                          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>you are</p>
                        </div>
                      </Ring>
                      <p style={{ fontSize: 15, fontWeight: 500, marginTop: 18 }}>Choose your block</p>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 16 }}>
                        Pick one, commit, then step away from the screen.
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                        {PRESETS.map((p) => (
                          <motion.button key={p.min} whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} onClick={() => startFocus(p.min)}
                            className="press"
                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)', borderRadius: 'var(--r-pill)', padding: '10px 18px', fontSize: 13, fontWeight: 500 }}>
                            {p.min} min · {p.label}
                          </motion.button>
                        ))}
                      </div>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 14 }}>
                        {focusMinToday > 0 && `${focusMinToday} min focused today · `}
                        Phone face down. That's the deal.
                      </p>
                    </>
                  )}

                  {paused && (
                    <>
                      <Ring value={progress} size={150} stroke={9} color="var(--sand)">
                        <div>
                          <p className="num" style={{ fontSize: 34, fontWeight: 500, color: 'var(--text)' }}>
                            {mm}:{String(ss).padStart(2, '0')}
                          </p>
                          <p style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                            paused
                          </p>
                        </div>
                      </Ring>
                      <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 18, lineHeight: 1.55 }}>
                        Your {focusMin} min block is paused — the time you've done is still here.
                      </p>
                      <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <Button onClick={togglePause}>Resume</Button>
                        <Button variant="ghost" onClick={() => stopFocus(true)}>Save & stop</Button>
                        <Button variant="ghost" onClick={() => stopFocus(false)}>Discard</Button>
                      </div>
                    </>
                  )}

                  {running && (
                    <>
                      <Ring value={progress} size={150} stroke={9} color="var(--accent)">
                        <div>
                          <p className="num" style={{ fontSize: 34, fontWeight: 500, color: 'var(--text)' }}>
                            {mm}:{String(ss).padStart(2, '0')}
                          </p>
                          <p style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                            {focusMin} min block
                          </p>
                        </div>
                      </Ring>
                      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
                        style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 18, lineHeight: 1.55 }}>
                        Eyes off the screen every few minutes.<br />Stand, stretch, look out the window.
                      </motion.p>
                      <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <Button variant="ghost" onClick={() => setZen(true)}><Icon name="Moon" size={15} /> Focus screen</Button>
                        <Button variant="ghost" onClick={() => stopFocus(false)}>Discard</Button>
                        <Button onClick={() => stopFocus(true)}>Finish early & save</Button>
                      </div>
                    </>
                  )}

                  <AnimatePresence>
                    {focusDone && (
                      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={springBouncy} style={{ textAlign: 'center' }}>
                        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...springBouncy, delay: 0.1 }}
                          style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--good-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                          <Icon name="Check" size={32} style={{ color: 'var(--good)' }} />
                        </motion.div>
                        <p style={{ fontSize: 17, fontWeight: 500 }}>Block complete.</p>
                        <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.55 }}>
                          Stand up. Look at something 6 meters away.<br />Drink water. You earned this.
                        </p>
                        <Button style={{ marginTop: 18 }} onClick={logDone}>Log it</Button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Card>
              </StaggerItem>

      {/* The focus screen: black, one breathing circle, the time left. The block keeps going if you leave it. */}
      <FocusScreen
        open={zen && (running || paused || focusDone)}
        minutes={focusMin}
        left={focusLeft}
        running={running}
        done={focusDone}
        onPauseToggle={togglePause}
        onFinish={() => stopFocus(true)}
        onLog={() => { logDone(); setZen(false); }}
        onClose={() => setZen(false)}
      />
    </>
  );
}
