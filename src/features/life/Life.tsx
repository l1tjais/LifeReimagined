import { AnimatePresence, motion } from 'framer-motion';
import { PauseLookBackCard } from '../pause/PauseLookBack';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, todayISO, lastNDays, weekdayShort, greeting, prettyDate, reviewWeekOf } from '../../lib/date';
import { uid } from '../../lib/format';
import { consumePeopleRequest, consumeReviewRequest, onPeopleRequest, onReviewRequest } from '../../lib/deeplink';
import { People } from '../people/People';
import { Button, Card, Chip, EmptyState, Icon, Ring } from '../../ui/bits';
import { AnimatedNumber } from '../../ui/Animate';
import { ChooseWhatShows, Fold, FoldLabel } from '../../ui/Fold';
import { featureCheck } from '../../lib/features';
import { Stagger, StaggerItem, springSnappy, springBouncy, springSoft } from '../../ui/motion';
import { ScrubLine, scrubDay, scrubDim, useScrub } from '../../ui/Scrub';
import { Field, NumberInput, Select, Sheet, TextInput, TextArea } from '../../ui/Sheet';
import { Segmented } from '../../ui/bits';
import { useFocusIgnition } from '../automations/Automations';
import { DEFAULT_COORDS, formatHHMM, solarTimes } from '../../lib/solar';
import { MemoryJar } from './PlacesWaterJar';
import { YourPlaces } from './PlacesMap';
import { placesSummary } from '../../lib/places';
import { useUI } from '../../lib/ui';
import { LifeReport } from './LifeReport';
import { AboutYou, ThenAndNowCard, aboutSummary } from '../about/AboutYou';
import { ABOUT_FOLD } from '../about/learn';
import { ChapterCard, chapterSummary } from '../chapters/Chapters';
import { CHAPTER_FOLD } from '../chapters/chapterLogic';
import { BoredButton, OutingCard, OutingSetting, PeopleNudge } from './LifeNow';
import { cancelFocusEnd, clearWalkOngoing, loadFocus, loadWalk, saveFocus, saveWalk, scheduleFocusEnd, showWalkOngoing } from './timerKeep';
import { SkillsCard } from '../skills/Skills';
import { WinsJournal } from '../rough/Wins';
import { AdventureDice } from './AdventureDice';
import { FocusScreen, requestFocusScreen, takeFocusScreenRequest } from '../calm/FocusScreen';
import { isAndroidNative } from '../../lib/native';

type LifeView = 'today' | 'people' | 'review';

const PRESETS = [
  { min: 25, label: 'Pomodoro', note: 'Classic deep-work block.' },
  { min: 45, label: 'Deep work', note: 'Longer stretch, deeper focus.' },
  { min: 5, label: 'Breather', note: 'A short mindful pause.' },
];

const KIND_META: Record<string, { icon: Parameters<typeof Icon>[0]['name']; label: string; color: string }> = {
  walk: { icon: 'Walk', label: 'Walk', color: 'var(--accent)' },
  errand: { icon: 'ShoppingCart', label: 'Errand', color: 'var(--sand)' },
  nature: { icon: 'MoonStars', label: 'Nature', color: 'var(--good)' },
  sport: { icon: 'Activity', label: 'Sport', color: 'var(--warn)' },
};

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

// ---- Walk timer store (module-level, optional GPS distance via geolocation) ----
type WalkTimer = {
  active: boolean;
  startedAt: number | null;
  elapsedSec: number;
  distanceKm: number;
  gpsStatus: 'idle' | 'watching' | 'unavailable';
  lastCoords: { lat: number; lon: number } | null;
};
let walkTimer: WalkTimer = { active: false, startedAt: null, elapsedSec: 0, distanceKm: 0, gpsStatus: 'idle', lastCoords: null };
const walkSubs = new Set<() => void>();
let walkTick: ReturnType<typeof setInterval> | null = null;
let walkWatchId: number | null = null;

const emitWalk = () => { walkSubs.forEach((f) => f()); };
const walkSet = (patch: Partial<WalkTimer>) => {
  walkTimer = { ...walkTimer, ...patch };
  emitWalk();
  if ('active' in patch || 'distanceKm' in patch || 'startedAt' in patch) {
    saveWalk(walkTimer.active && walkTimer.startedAt !== null ? { startedAt: walkTimer.startedAt, distanceKm: walkTimer.distanceKm } : null);
  }
};

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function stopWalkHandles() {
  if (walkTick) { clearInterval(walkTick); walkTick = null; }
  if (walkWatchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try { navigator.geolocation.clearWatch(walkWatchId); } catch { /* ignore */ }
  }
  walkWatchId = null;
}

// Starts a walk, or picks one back up after Android closed the app. The time
// keeps counting from when you set off; distance only adds up while the app runs.
function startWalkTimer(resume?: { startedAt: number; distanceKm: number }) {
  stopWalkHandles();
  const hasGeo = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const startedAt = resume?.startedAt ?? Date.now();
  walkSet({
    active: true,
    startedAt,
    elapsedSec: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
    distanceKm: resume?.distanceKm ?? 0,
    gpsStatus: hasGeo ? 'watching' : 'unavailable',
    lastCoords: null,
  });
  void showWalkOngoing(startedAt);
  walkTick = setInterval(() => {
    if (!walkTimer.active || walkTimer.startedAt === null) return;
    walkSet({ elapsedSec: Math.floor((Date.now() - walkTimer.startedAt) / 1000) });
  }, 1000);
  if (hasGeo) {
    try {
      walkWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const next = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          if (walkTimer.lastCoords) {
            const delta = haversineKm(walkTimer.lastCoords, next);
            // Ignore tiny GPS jitter (< 5m) and impossible jumps (> 2km per fix)
            if (delta >= 0.005 && delta <= 2) {
              walkSet({ lastCoords: next, distanceKm: walkTimer.distanceKm + delta, gpsStatus: 'watching' });
              return;
            }
          }
          walkSet({ lastCoords: next, gpsStatus: 'watching' });
        },
        () => { walkSet({ gpsStatus: 'unavailable' }); },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
      );
    } catch {
      walkSet({ gpsStatus: 'unavailable' });
    }
  }
}

const subscribeWalk = (cb: () => void) => { walkSubs.add(cb); return () => { walkSubs.delete(cb); }; };
const getWalkSnapshot = () => walkTimer;
function useWalkTimer(): WalkTimer {
  return useSyncExternalStore(subscribeWalk, getWalkSnapshot);
}
{
  const saved = loadWalk();
  if (saved) startWalkTimer(saved);
  else void clearWalkOngoing();
}

export function Life() {
  const { data, update } = useStore();
  const toast = useToast();
  const ignite = useFocusIgnition();
  const [pickedView, setView] = useState<LifeView>(() => (consumeReviewRequest() ? 'review' : consumePeopleRequest() ? 'people' : 'today'));
  // Parts you switched off in Settings > What you use stay hidden; their data stays.
  const on = featureCheck(data);
  const viewOn = (v: LifeView) => v === 'today' || (v === 'people' ? on('life.people') : on('life.review'));
  const view: LifeView = viewOn(pickedView) ? pickedView : 'today';
  const viewOptions = ([
    { value: 'today', label: 'Today' },
    { value: 'people', label: 'People' },
    { value: 'review', label: 'Sunday review' },
  ] as { value: LifeView; label: string }[]).filter((o) => viewOn(o.value));

  // Open the review view if another screen (e.g. the Dashboard nudge) asks for it
  useEffect(() => onReviewRequest(() => setView('review')), []);
  useEffect(() => onPeopleRequest(() => setView('people')), []);

  // ---- Focus timer state (lives in the module-level store above) ----
  const ft = useFocusTimer();
  const wt = useWalkTimer();
  const focusMin = ft.min;
  const focusLeft = ft.left;
  const running = ft.running;
  const focusDone = ft.done;
  const paused = !running && !focusDone && focusLeft > 0 && focusLeft < focusMin * 60;
  // The focus screen opens by itself when a block starts on the phone.
  const [zen, setZen] = useState(takeFocusScreenRequest);

  // ---- Outdoor logging ----
  const [outdoorOpen, setOutdoorOpen] = useState(false);
  const [outMin, setOutMin] = useState('20');
  const [outKind, setOutKind] = useState<'walk' | 'errand' | 'nature' | 'sport'>('walk');
  const [outNote, setOutNote] = useState('');

  // ---- Walk picker (Feature 6) ----
  const [walkBudget, setWalkBudget] = useState<15 | 30 | 60>(30);
  const [walkIdea, setWalkIdea] = useState<string | null>(null);

  const WALK_PROMPTS: Record<15 | 30 | 60, string[]> = {
    15: ['Walk around the block without headphones', 'Grab fresh air and look up at the sky', 'Short loop to the nearest corner and back'],
    30: ['Walk a route you have not taken this week', 'Leave the phone on silent and notice 3 new details', 'Walk to get a coffee or water instead of ordering'],
    60: ['Explore the park slowly with no destination', 'Bring a physical book to a bench outside', 'Walk to a farther neighborhood and take a different way home'],
  };

  const pickWalk = () => {
    const placesSorted = [...data.places].sort((a, b) => (a.lastVisit ?? '').localeCompare(b.lastVisit ?? ''));
    const placeIdeas = placesSorted.slice(0, 2).map((p) => `Visit ${p.name} (${walkBudget} min round trip)`);
    const pool = [...placeIdeas, ...WALK_PROMPTS[walkBudget]];
    const filtered = pool.length > 1 ? pool.filter((x) => x !== walkIdea) : pool;
    setWalkIdea(filtered[Math.floor(Math.random() * filtered.length)]);
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      toast('Location unavailable on this device');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        update((d) => {
          d.settings.locationLat = pos.coords.latitude;
          d.settings.locationLon = pos.coords.longitude;
        });
        toast('Location saved for golden-hour times');
      },
      () => toast("Couldn't get location — using default"),
      { timeout: 8000 },
    );
  };

  const solar = solarTimes(
    new Date(),
    data.settings.locationLat ?? DEFAULT_COORDS.lat,
    data.settings.locationLon ?? DEFAULT_COORDS.lon,
  );
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  const t = todayISO();
  const todayOutdoor = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
  const goal = data.settings.outdoorGoalMin;
  const focusToday = data.focusSessions.filter((f) => f.date === t);
  const focusMinToday = focusToday.reduce((s, f) => s + f.minutes, 0);
  const ratingToday = data.ratings.find((r) => r.date === t);
  const lookingBackSummary = [
    on('life.lookingBack') ? (ratingToday ? `Today rated ${ratingToday.rating} of 5` : 'Your days') : null,
    on('life.wins') && data.wins.length ? `${data.wins.length} big win${data.wins.length === 1 ? '' : 's'}` : null,
    on('life.lookingBack') ? `${data.memories.length} in the memory jar` : null,
  ].filter(Boolean).join(' · ') || 'Big wins';
  const { navigate } = useUI();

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

  // "Go now" from the outing or "I'm bored": start the walk timer, unless a walk is already going.
  const goOut = (title: string) => {
    if (!walkTimer.active) startWalkTimer();
    toast(`Walk started: ${title.charAt(0).toLowerCase()}${title.slice(1)}. Enjoy it.`);
  };

  const logOutdoor = () => {
    const v = parseInt(outMin, 10);
    if (!v || v <= 0) return;
    update((d) => { d.outdoor.push({ id: uid(), date: t, minutes: v, kind: outKind, note: outNote || undefined }); });
    setOutdoorOpen(false); setOutMin('20'); setOutNote('');
    toast(`+${v} min outside — well done`);
  };

  const finishWalk = (save: boolean) => {
    const elapsed = walkTimer.startedAt ? Math.floor((Date.now() - walkTimer.startedAt) / 1000) : walkTimer.elapsedSec;
    const dist = walkTimer.distanceKm;
    stopWalkHandles();
    walkSet({ active: false, startedAt: null, elapsedSec: 0, distanceKm: 0, gpsStatus: 'idle', lastCoords: null });
    void clearWalkOngoing();
    if (!save) return;
    const mins = Math.max(1, Math.round(elapsed / 60));
    const entry = {
      id: uid(),
      date: t,
      minutes: mins,
      kind: 'walk' as const,
      note: dist >= 0.05 ? `${dist.toFixed(2)} km walk` : undefined,
    };
    update((d) => { d.outdoor.push(entry); });
    toast(`Logged ${mins} min walk${dist >= 0.05 ? ` · ${dist.toFixed(2)} km` : ''}`, () => {
      update((d) => { d.outdoor = d.outdoor.filter((o) => o.id !== entry.id); });
    });
  };

  const mm = Math.floor(focusLeft / 60);
  const ss = focusLeft % 60;
  const progress = 1 - focusLeft / (focusMin * 60);

  // last 14 days rating mosaic
  const mosaic = lastNDays(14).map((d) => ({ date: d, r: data.ratings.find((x) => x.date === d)?.rating ?? 0 }));

  // The week outside, read one day at a time with a finger.
  const outWeek = lastNDays(7).map((d) => ({ date: d, mins: data.outdoor.filter((o) => o.date === d).reduce((n, o) => n + o.minutes, 0) }));
  const outScrub = useScrub({ count: outWeek.length });
  const outDay = outScrub.active !== null ? outWeek[outScrub.active] : null;
  const outDaysMet = outWeek.filter((w) => w.mins >= goal && goal > 0).length;

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">{greeting()}, outside is waiting</p>
              <h1 className="lr-page-title">Life</h1>
            </div>
            {viewOptions.length > 1 && (
              <Segmented
                value={view}
                onChange={setView}
                options={viewOptions}
              />
            )}
          </div>
        </StaggerItem>

        <AnimatePresence mode="wait">
          {view === 'today' && (
            <motion.div key="today" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
              {/* Right now: bored, someone you miss, today's outing */}
              {(on('life.bored') || on('life.dice') || on('life.people') || (on('life.outside') && data.settings.dailyOutingGoal)) && (
              <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, alignItems: 'start' }}>
                {(on('life.bored') || on('life.dice') || on('life.people')) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {on('life.bored') && <BoredButton onGo={goOut} onFocus5={() => startFocus(5)} />}
                    {on('life.dice') && <AdventureDice onGo={goOut} />}
                    {on('life.people') && <PeopleNudge />}
                  </div>
                )}
                {on('life.outside') && data.settings.dailyOutingGoal && <OutingCard onGo={goOut} />}
              </div>
              )}

              {/* Skills you're building, one tiny step at a time */}
              {on('life.skills') && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <SkillsCard />
                </div>
              )}

              {/* Outside quota card */}
              {on('life.outside') && (
              <StaggerItem>
                <Card style={{ padding: 24, height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <p style={{ fontSize: 15, fontWeight: 500 }}>Time outside today</p>
                    <Chip tone={todayOutdoor >= goal ? 'good' : 'neutral'}>{todayOutdoor}/{goal} min</Chip>
                  </div>
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Ring celebrate="outside" value={goal ? todayOutdoor / goal : 0} size={130} stroke={10} color={todayOutdoor >= goal ? 'var(--good)' : 'var(--sand)'}>
                      <div style={{ textAlign: 'center' }}>
                        <p className="num" style={{ fontSize: 30, fontWeight: 500 }}>
                          <AnimatedNumber value={todayOutdoor} />
                        </p>
                        <p style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>minutes</p>
                      </div>
                    </Ring>
                  </div>
                  {wt.active ? (
                    <div style={{ marginTop: 14, background: 'var(--good-soft)', borderRadius: 'var(--r-md)', padding: '12px 14px', textAlign: 'center' }}>
                      <p className="num" style={{ fontSize: 22, fontWeight: 500, color: 'var(--good)' }}>
                        {Math.floor(wt.elapsedSec / 60)}:{String(wt.elapsedSec % 60).padStart(2, '0')}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {wt.gpsStatus === 'unavailable'
                          ? 'Timer only (GPS unavailable)'
                          : wt.distanceKm >= 0.01
                            ? `${wt.distanceKm.toFixed(2)} km · GPS active`
                            : 'Walking · waiting for GPS'}
                      </p>
                      <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'center' }}>
                        <Button variant="ghost" onClick={() => finishWalk(false)}>Discard</Button>
                        <Button onClick={() => finishWalk(true)}><Icon name="Check" size={15} /> End & log</Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {todayOutdoor >= goal ? (
                        <p style={{ fontSize: 13, color: 'var(--good)', textAlign: 'center', marginTop: 14 }}>
                          Goal met. Your body thanks you.
                        </p>
                      ) : (
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center', marginTop: 14 }}>
                          {goal - todayOutdoor} min to go — a short loop around the block counts.
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                        <Button style={{ flex: 1, justifyContent: 'center' }} onClick={() => startWalkTimer()}>
                          <Icon name="Walk" size={16} /> Start walk
                        </Button>
                        <Button variant="ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setOutdoorOpen(true)}>
                          Log time
                        </Button>
                      </div>
                    </>
                  )}
                  <ScrubLine
                    align="center"
                    style={{ marginTop: 14 }}
                    text={outDay ? `${scrubDay(outDay.date)}: ${outDay.mins ? `${outDay.mins} min outside` : 'no time outside logged'}` : null}
                    idle={`Goal met ${outDaysMet} of the last 7 days`}
                  />
                  <div {...outScrub.bind} style={{ ...outScrub.bind.style, display: 'flex', gap: 6, marginTop: 4, justifyContent: 'center' }} aria-label="Time outside this week. Slide along to read each day.">
                    {outWeek.map(({ date: d, mins }, i) => {
                      const frac = Math.min(1, mins / Math.max(1, goal));
                      return (
                        <div key={d} style={{ flex: 1, textAlign: 'center', ...scrubDim(outScrub.active, i) }}>
                          <div style={{ height: 30, borderRadius: 8, background: 'var(--surface-tint)', position: 'relative', overflow: 'hidden' }}>
                            <motion.div initial={{ height: 0 }} animate={{ height: `${frac * 100}%` }} transition={springSnappy}
                              style={{ position: 'absolute', bottom: 0, width: '100%', background: frac >= 1 ? 'var(--good)' : 'var(--sand)' }} />
                          </div>
                          <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{weekdayShort(d)[0]}</p>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </StaggerItem>
              )}

              {/* Focus card */}
              {on('life.focus') && (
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
              )}

              {/* The rest folds away: one line each */}
              <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
                {(on('life.outside') || on('life.places') || on('life.lookingBack') || on('life.wins') || on('life.chapters')) && <FoldLabel>More</FoldLabel>}
                {!(['life.outside', 'life.focus', 'life.bored', 'life.dice', 'life.skills', 'life.people', 'life.places', 'life.lookingBack', 'life.wins', 'life.chapters'] as const).some(on) && (
                  <EmptyState icon="Sun" title="Nothing here right now" body="You switched off every part of Life's day view. Turn on the ones you want under What you use." />
                )}
                {on('life.chapters') && (
                <Fold id={CHAPTER_FOLD} icon="Compass" tone="var(--accent)" title="Chapter" summary={chapterSummary(data)}>
                  <ChapterCard />
                </Fold>
                )}
                {on('life.outside') && (
                <Fold id="life-g-out" icon="Walk" tone="var(--good)" title="Going out" summary={[
                  data.settings.dailyOutingGoal ? 'Daily outing on' : 'Daily outing off',
                  solar ? `golden hour ${formatHHMM(solar.goldenHourStartMin)}` : null,
                ].filter(Boolean).join(' · ')}>
                  <div className="lr-fold-stack">
                  <OutingSetting />
                
                  <Card style={{ padding: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Icon name="Compass" size={16} style={{ color: 'var(--accent)' }} />
                        <p style={{ fontSize: 15, fontWeight: 500 }}>Pick a walk for me</p>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {([15, 30, 60] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => { setWalkBudget(m); setWalkIdea(null); }}
                            className="press"
                            style={{
                              padding: '3px 9px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500,
                              background: walkBudget === m ? 'var(--accent)' : 'var(--surface-tint)',
                              color: walkBudget === m ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                            }}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                    </div>
                    <p style={{ fontSize: 13, color: walkIdea ? 'var(--text)' : 'var(--text-secondary)', lineHeight: 1.5, minHeight: 38 }}>
                      {walkIdea ?? 'Not sure where to go? Pick a time budget and let the app decide.'}
                    </p>
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <Button variant="ghost" onClick={pickWalk}>{walkIdea ? 'Another' : 'Pick for me'}</Button>
                      {walkIdea && (
                        <Button onClick={() => { startWalkTimer(); toast('Walk started — enjoy outside'); }}>
                          <Icon name="Walk" size={15} /> Start walk
                        </Button>
                      )}
                    </div>
                  </Card>
                
                  <Card style={{ padding: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Icon name="Sun" size={16} style={{ color: 'var(--sand)' }} />
                        <p style={{ fontSize: 15, fontWeight: 500 }}>Golden hour</p>
                      </div>
                      <button type="button" onClick={useMyLocation} className="press" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
                        {data.settings.locationLat !== undefined ? 'Update location' : 'Use my location'}
                      </button>
                    </div>
                    {solar ? (
                      <>
                        <p className="num" style={{ fontSize: 24, fontWeight: 500, marginTop: 4 }}>
                          {formatHHMM(solar.goldenHourStartMin)} – {formatHHMM(solar.sunsetMin)}
                        </p>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                          {nowMin < solar.goldenHourStartMin
                            ? (() => {
                                const diff = solar.goldenHourStartMin - nowMin;
                                const h = Math.floor(diff / 60);
                                const m = diff % 60;
                                return `Golden hour in ${h > 0 ? `${h}h ` : ''}${m}m — best light of the day for a walk.`;
                              })()
                            : nowMin <= solar.sunsetMin
                              ? `Golden hour is happening right now — ${solar.sunsetMin - nowMin} min until sunset.`
                              : `Sun set at ${formatHHMM(solar.sunsetMin)}. Sunrise tomorrow around ${formatHHMM(solar.sunriseMin)}.`}
                        </p>
                      </>
                    ) : (
                      <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No sunrise/sunset window today at this latitude.</p>
                    )}
                  </Card>
                
                  </div>
                </Fold>
                )}
                {on('life.places') && (
                <Fold id="life-g-places" icon="MapPin" tone="var(--accent)" title="Your places" summary={placesSummary(data.places)}>
                  <YourPlaces />
                </Fold>
                )}
                {(on('life.lookingBack') || on('life.wins')) && (
                <Fold id="life-g-back" icon="Sparkles" tone="var(--sand)" title="Looking back" summary={lookingBackSummary}>
                  <div className="lr-fold-stack">
                  {on('life.wins') && <WinsJournal />}
                  {on('life.lookingBack') && <>
                  <Card style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <p style={{ fontSize: 15, fontWeight: 500 }}>How was today, really?</p>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Rated in Check in on Health. Over weeks, this shows the shape of your life.
                      </p>
                    </div>
                    {ratingToday ? (
                      <Chip tone="good">Logged: {'★'.repeat(ratingToday.rating)}{'☆'.repeat(5 - ratingToday.rating)}</Chip>
                    ) : (
                      <Button variant="ghost" onClick={() => navigate('health')}>Rate it in Check in</Button>
                    )}
                  </div>
                  {mosaic.some((m) => m.r > 0) && (
                    <div style={{ display: 'flex', gap: 7, marginTop: 18, flexWrap: 'wrap' }}>
                      {mosaic.map((m) => (
                        <motion.div key={m.date} whileHover={{ scale: 1.2 }} title={`${m.date}: ${m.r ? m.r + '/5' : 'not logged'}`}
                          style={{
                            width: 26, height: 26, borderRadius: 8,
                            background: m.r === 0 ? 'var(--surface-tint-strong)'
                              : m.r <= 2 ? 'var(--bad-soft)' : m.r === 3 ? 'var(--warn-soft)' : 'var(--good-soft)',
                            border: m.r === 0 ? '1px dashed var(--line-strong)' : '1px solid transparent',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, color: m.r >= 4 ? 'var(--good)' : m.r === 3 ? 'var(--warn)' : m.r > 0 ? 'var(--bad)' : 'var(--text-muted)',
                          }}>
                          {m.r > 0 ? m.r : '·'}
                        </motion.div>
                      ))}
                    </div>
                  )}
                </Card>
                
                  <ThenAndNowCard />

                  <MemoryJar />
                  </>}
                  </div>
                </Fold>
                )}
                <Fold id={ABOUT_FOLD} icon="User" tone="var(--accent)" title="About you" summary={aboutSummary(data)}>
                  <AboutYou />
                </Fold>
              </div>
            </motion.div>
          )}

          {view === 'people' && <People key="people" />}

          {view === 'review' && (
            <div key="review" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <PauseLookBackCard />
              <SundayReview />
            </div>
          )}
        </AnimatePresence>
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>

      {/* Outdoor sheet */}
      <Sheet open={outdoorOpen} onClose={() => { setOutdoorOpen(false); setOutMin('20'); setOutKind('walk'); setOutNote(''); }} title="Log time outside">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Minutes"><NumberInput value={outMin} onChange={(e) => setOutMin(e.target.value)} autoFocus /></Field>
          <Field label="What did you do?">
            <Select value={outKind} onChange={(e) => setOutKind(e.target.value as typeof outKind)}>
              {Object.entries(KIND_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Note (optional)"><TextInput placeholder="e.g. walked to the store" value={outNote} onChange={(e) => setOutNote(e.target.value)} /></Field>
        <Button onClick={logOutdoor} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Log it</Button>
      </Sheet>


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
    </div>
  );
}

// ==================== Sunday Review ====================
function SundayReview() {
  const { data, update } = useStore();
  const toast = useToast();

  // Monday–Sunday window for the review week (including Monday-morning grace window).
  const weekOf = reviewWeekOf();
  const existing = data.reviews.find((r) => r.weekOf === weekOf);

  const [wins, setWins] = useState(existing?.wins ?? '');
  const [slips, setSlips] = useState(existing?.slips ?? '');
  const [energy, setEnergy] = useState<number>(existing?.energy ?? 3);
  const [focusNext, setFocusNext] = useState(existing?.focusNext ?? '');
  const [saved, setSaved] = useState(!!existing);

  const weekStats = (() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekOf, i));
    const outMin = data.outdoor.filter((o) => days.includes(o.date)).reduce((s, o) => s + o.minutes, 0);
    const focusMin = data.focusSessions.filter((f) => days.includes(f.date)).reduce((s, f) => s + f.minutes, 0);
    const habitsDone = data.checks.filter((c) => days.includes(c.date)).length;
    const avgRating = (() => {
      const rs = data.ratings.filter((r) => days.includes(r.date));
      return rs.length ? (rs.reduce((s, r) => s + r.rating, 0) / rs.length).toFixed(1) : '—';
    })();
    return { outMin, focusMin, habitsDone, avgRating };
  })();

  const save = () => {
    update((d) => {
      d.reviews = d.reviews.filter((r) => r.weekOf !== weekOf);
      d.reviews.push({ id: uid(), weekOf, wins, slips, energy: energy as 1 | 2 | 3 | 4 | 5, outdoorMinutes: weekStats.outMin, focusNext });
    });
    setSaved(true);
    toast('Week reflected. Onward.');
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Your week in numbers</p>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 16 }}>Week of {prettyDate(weekOf)}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
          {[
            { label: 'Outside', value: `${weekStats.outMin} min`, icon: 'Walk' as const },
            { label: 'Focus', value: `${weekStats.focusMin} min`, icon: 'Clock' as const },
            { label: 'Habits done', value: String(weekStats.habitsDone), icon: 'Check' as const },
            { label: 'Avg day rating', value: String(weekStats.avgRating), icon: 'Flame' as const },
          ].map((s) => (
            <div key={s.label} style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14 }}>
              <Icon name={s.icon} size={16} style={{ color: 'var(--accent)' }} />
              <p className="num" style={{ fontSize: 20, fontWeight: 500, marginTop: 8 }}>{s.value}</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.label}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 4 }}>The five quiet questions</p>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16 }}>Five minutes, once a week. This is where change compounds.</p>
        <Field label="What went well?"><TextArea value={wins} onChange={(e) => { setWins(e.target.value); setSaved(false); }} placeholder="Even small ones count." /></Field>
        <Field label="What slipped, and why?"><TextArea value={slips} onChange={(e) => { setSlips(e.target.value); setSaved(false); }} placeholder="No judgment — just notice." /></Field>
        <Field label="Energy this week">
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <motion.button key={n} whileTap={{ scale: 0.88 }} onClick={() => { setEnergy(n); setSaved(false); }}
                style={{
                  flex: 1, height: 40, borderRadius: 'var(--r-sm)',
                  background: energy >= n ? 'var(--accent)' : 'var(--surface-tint)',
                  color: energy >= n ? 'var(--accent-contrast)' : 'var(--text-muted)', fontSize: 13, fontWeight: 500,
                }}>{n}</motion.button>
            ))}
          </div>
        </Field>
        <Field label="One focus for next week"><TextInput value={focusNext} onChange={(e) => { setFocusNext(e.target.value); setSaved(false); }} placeholder="One thing, not ten." /></Field>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {saved ? 'Saved — update anyway' : 'Save this week'}
        </Button>
      </Card>

      {data.reviews.length > 1 && (
        <Card style={{ padding: 20 }}>
          <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 14 }}>Past reflections</p>
          {[...data.reviews].sort((a, b) => b.weekOf.localeCompare(a.weekOf)).slice(0, 6).map((r) => (
            <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>Week of {prettyDate(r.weekOf)}</p>
              {r.focusNext && <p style={{ fontSize: 13, marginTop: 4 }}>🎯 {r.focusNext}</p>}
              {r.wins && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{r.wins}</p>}
            </div>
          ))}
        </Card>
      )}

      <LifeReport />
    </motion.div>
  );
}
