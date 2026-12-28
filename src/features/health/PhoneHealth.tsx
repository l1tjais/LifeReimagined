// Steps, walking distance, sleep and workouts, filled in from the phone's health
// data (Health Connect). Connecting happens here too: one button, then Android's
// own permission screen. On Windows the numbers still show (they come over with
// Wi-Fi sync), but connecting is only possible on the phone.
import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { isoOf, lastNDays, todayISO, weekdayShort, prettyDate } from '../../lib/date';
import { Button, Card, Chip, Icon, Ring, Toggle } from '../../ui/bits';
import { AnimatedNumber } from '../../ui/Animate';
import { springSnappy } from '../../ui/motion';
import { ScrubLine, scrubDay, scrubDim, useScrub } from '../../ui/Scrub';
import { NumberInput } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import {
  DEFAULT_STEP_GOAL, READ_TYPES, askPhoneHealth, isOutdoorWorkout, openHealthConnect,
  phoneHealthAllowed, phoneHealthBuiltIn, phoneHealthState, syncPhoneHealth, workoutName,
} from '../../lib/phoneHealth';
import type { PhoneHealthState, ReadType } from '../../lib/phoneHealth';
import { formatDuration } from './HealthExtras';

const PERM_LABELS: Record<ReadType, string> = {
  steps: 'Steps',
  distance: 'Distance',
  sleep: 'Sleep',
  workouts: 'Workouts',
};

const ago = (ms: number): string => {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h}h ago` : prettyDate(isoOf(new Date(ms)));
};

/** The one-line summary on the folded "Steps and workouts" row. */
export function movingSummary(
  stepDays: { date: string; steps: number; km?: number }[],
  workouts: { date: string }[],
  connected: boolean,
): string {
  const t = todayISO();
  const todayEntry = stepDays.find((s) => s.date === t);
  const steps = todayEntry?.steps;
  const km = todayEntry?.km;
  const week = lastNDays(7);
  const count = workouts.filter((w) => week.includes(w.date)).length;
  if (steps === undefined && !km && !count) return connected ? 'Waiting for your phone' : 'Fill in from your phone';
  const parts: string[] = [];
  if (steps !== undefined) parts.push(`${steps.toLocaleString()} steps${km ? ` · ${km} km` : ''} today`);
  else if (km) parts.push(`${km} km today`);
  if (count) parts.push(`${count} workout${count === 1 ? '' : 's'} this week`);
  return parts.join(' · ');
}

export function MovingCard() {
  const { data, update } = useStore();
  const dataRef = useRef(data);
  dataRef.current = data;
  const toast = useToast();
  const ph = data.settings.phoneHealth;
  const connected = !!ph?.on;
  const [state, setState] = useState<PhoneHealthState>(phoneHealthBuiltIn() ? 'ready' : 'notHere');
  const [allowed, setAllowed] = useState<ReadType[]>([]);
  const [asking, setAsking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [editGoal, setEditGoal] = useState(false);
  const goal = data.settings.stepGoal || DEFAULT_STEP_GOAL;
  const [goalDraft, setGoalDraft] = useState(String(goal));

  useEffect(() => {
    let alive = true;
    const check = () => {
      void phoneHealthState().then((s) => {
        if (!alive) return;
        setState(s);
        if (s !== 'ready') return;
        void phoneHealthAllowed().then((list) => {
          if (!alive) return;
          setAllowed(list);
          // If the user already granted permissions in Android Health Connect settings, sync automatically.
          if (list.length > 0 && !dataRef.current.settings.phoneHealth?.on) {
            update((d) => { d.settings.phoneHealth = { ...(d.settings.phoneHealth ?? {}), on: true }; });
          } else if (list.length > 0 && dataRef.current.settings.phoneHealth?.on) {
            window.dispatchEvent(new Event('lr:phone-health-sync'));
          }
        });
      });
    };
    check();
    // Coming back after installing Health Connect or changing what it may share.
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async () => {
    hapticTap();
    setAsking(true);
    const ok = await askPhoneHealth();
    const list = await phoneHealthAllowed();
    setAllowed(list);
    setAsking(false);
    if (!ok) {
      toast('Nothing was shared. You can allow it any time in Health Connect.');
      return;
    }
    update((d) => { d.settings.phoneHealth = { ...(d.settings.phoneHealth ?? {}), on: true }; });
    hapticSuccess();
    toast('Connected. Steps, distance, sleep and workouts now fill in by themselves.');
    window.setTimeout(() => window.dispatchEvent(new Event('lr:phone-health-sync')), 250);
  };

  const syncNow = async () => {
    hapticTap();
    setSyncing(true);
    const res = await syncPhoneHealth(() => dataRef.current, update);
    setAllowed(res.allowed);
    setSyncing(false);
    if (!res.ok) {
      toast(res.error || 'Could not read Health Connect.');
      return;
    }
    const parts: string[] = [];
    if (res.stepsToday > 0) parts.push(`${res.stepsToday.toLocaleString()} steps`);
    if (res.kmToday > 0) parts.push(`${res.kmToday} km`);
    if (res.lastNightMin) parts.push(`sleep ${formatDuration(res.lastNightMin, true)}`);
    if (res.workoutsCount > 0) parts.push(`${res.workoutsCount} workout${res.workoutsCount === 1 ? '' : 's'}`);
    if (parts.length > 0) {
      toast(`Updated: ${parts.join(' · ')}`);
    } else {
      const missing = READ_TYPES.filter((t) => !res.allowed.includes(t)).map((t) => PERM_LABELS[t]);
      toast(missing.length > 0
        ? `No recent entries found. Missing access: ${missing.join(', ')}.`
        : 'Connected, but no recent entries were found in Health Connect yet.');
    }
  };

  const disconnect = () => {
    update((d) => { if (d.settings.phoneHealth) d.settings.phoneHealth.on = false; });
    toast('Stopped reading from your phone. What came in so far stays.');
  };

  const setOutdoor = (v: boolean) => {
    update((d) => { if (d.settings.phoneHealth) d.settings.phoneHealth.outdoor = v; });
  };

  const saveGoal = () => {
    const n = Math.round(parseInt(goalDraft, 10) || 0);
    if (n >= 500 && n <= 50000) update((d) => { d.settings.stepGoal = n; });
    setEditGoal(false);
  };

  const t = todayISO();
  const todayEntry = data.stepDays.find((s) => s.date === t);
  const today = todayEntry?.steps ?? 0;
  const todayKm = todayEntry?.km;
  const week = lastNDays(7);
  const weekSteps = week.map((day) => {
    const found = data.stepDays.find((s) => s.date === day);
    return { day, steps: found ? found.steps : null, km: found?.km };
  });
  const withData = weekSteps.filter((x) => x.steps !== null);
  const avg = withData.length ? Math.round(withData.reduce((n, x) => n + (x.steps ?? 0), 0) / withData.length) : null;
  const recent = data.workouts.filter((w) => week.includes(w.date)).slice().reverse();
  const latestNight = data.sleepLogs.slice().sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  const hasAny = data.stepDays.length > 0 || data.workouts.length > 0 || latestNight !== null;
  const missingPerms = READ_TYPES.filter((type) => !allowed.includes(type));

  // ---- Not connected yet ----
  if (!connected) {
    return (
      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 6 }}>Fill this in from your phone</p>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Your steps, walking distance, last night&apos;s sleep and your workouts, without typing. They come from Health Connect,
          where your phone, watch or fitness app already keeps them. Nothing leaves this phone.
        </p>
        {state === 'ready' && (
          <Button onClick={() => { void connect(); }} disabled={asking} style={{ marginTop: 14 }}>
            <Icon name="Heart" size={15} /> {asking ? 'Waiting for Android…' : 'Connect Health Connect'}
          </Button>
        )}
        {state === 'needsApp' && (
          <>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.45 }}>
              This phone needs the Health Connect app first (or an update to it).
            </p>
            <Button variant="ghost" onClick={() => { void openHealthConnect(); }} style={{ marginTop: 10 }}>
              Get Health Connect
            </Button>
          </>
        )}
        {state === 'notHere' && (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.45 }}>
            Connect it in the app on your Android phone.{hasAny ? ' What your phone already sent shows below.' : ''}
          </p>
        )}
        {hasAny && <StepsAndWorkouts today={today} todayKm={todayKm} goal={goal} avg={avg} weekSteps={weekSteps} recent={recent} latestNight={latestNight} />}
      </Card>
    );
  }

  // ---- Connected ----
  return (
    <Card style={{ padding: 20 }}>
      <StepsAndWorkouts
        today={today}
        todayKm={todayKm}
        goal={goal}
        avg={avg}
        weekSteps={weekSteps}
        recent={recent}
        latestNight={latestNight}
        onGoal={() => { setGoalDraft(String(goal)); setEditGoal(true); }}
      />

      {editGoal && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <NumberInput value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} autoFocus aria-label="Steps a day" />
          <Button onClick={saveGoal}>Save</Button>
        </div>
      )}

      {state === 'ready' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {READ_TYPES.map((type) => {
              const on = allowed.includes(type);
              return (
                <Chip key={type} tone={on ? 'good' : 'warn'}>
                  {on ? '✓ ' : ''}{PERM_LABELS[type]}
                </Chip>
              );
            })}
          </div>
          {missingPerms.length > 0 && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Missing access for {missingPerms.map((t) => PERM_LABELS[t]).join(', ')}. Tap{' '}
              <button type="button" className="press" onClick={() => { void openHealthConnect(); }} style={{ color: 'var(--accent)', fontWeight: 500 }}>
                Choose what it shares
              </button>{' '}
              to turn them on.
            </p>
          )}
        </div>
      )}

      <div style={{ borderTop: '1px solid var(--line)', marginTop: 12, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Outdoor workouts count as time outside</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Walks, runs, rides and hikes fill your Outside ring.</p>
          </div>
          <Toggle checked={ph?.outdoor !== false} onChange={setOutdoor} label="Outdoor workouts count as time outside" />
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          From Health Connect{ph?.lastSync ? `, updated ${ago(ph.lastSync)}` : ''}.{' '}
          {state === 'ready' && (
            <button type="button" className="press" disabled={syncing} onClick={() => { void syncNow(); }} style={{ color: 'var(--accent)', fontWeight: 500 }}>
              {syncing ? 'Syncing…' : 'Update now'}
            </button>
          )}
          {state === 'ready' && <> · <button type="button" className="press" onClick={() => { void openHealthConnect(); }} style={{ color: 'var(--accent)', fontWeight: 500 }}>
            Choose what it shares
          </button></>}
          {' · '}
          <button type="button" className="press" onClick={disconnect} style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
            Stop
          </button>
        </p>
      </div>
    </Card>
  );
}

function StepsAndWorkouts({ today, todayKm, goal, avg, weekSteps, recent, latestNight, onGoal }: {
  today: number;
  todayKm?: number;
  goal: number;
  avg: number | null;
  weekSteps: { day: string; steps: number | null; km?: number }[];
  recent: { id: string; date: string; start: string; minutes: number; type: string; km?: number }[];
  latestNight: { date: string; bedTime: string; wakeTime: string; minutes: number; auto?: boolean } | null;
  onGoal?: () => void;
}) {
  const t = todayISO();
  const reached = today >= goal;
  const scrub = useScrub({ count: weekSteps.length });
  const picked = scrub.active !== null ? weekSteps[scrub.active] : null;
  const pickedWorkouts = picked ? recent.filter((w) => w.date === picked.day) : [];
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, marginTop: onGoal ? 0 : 16 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Steps</p>
        {avg !== null && <Chip tone={avg >= goal ? 'good' : 'neutral'}>avg {avg.toLocaleString()}</Chip>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Ring celebrate="steps" value={Math.min(1, today / goal)} size={80} stroke={9} color={reached ? 'var(--good)' : 'var(--accent)'}>
          <div style={{ textAlign: 'center' }}>
            <p className="num" style={{ fontSize: 15, fontWeight: 600 }}><AnimatedNumber value={today} /></p>
            <p style={{ fontSize: 9, color: 'var(--text-muted)' }}>today</p>
          </div>
        </Ring>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {reached ? 'Goal reached. Nice walking.' : `${(goal - today).toLocaleString()} to go. A short walk does it.`}
            {todayKm ? ` · ${todayKm} km walked` : ''}
          </p>
          {onGoal && (
            <button type="button" className="press" onClick={onGoal} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginTop: 4 }}>
              Goal: {goal.toLocaleString()} a day
            </button>
          )}
        </div>
      </div>

      {/* The week as small bars: slide along them to read each day */}
      <ScrubLine
        style={{ marginTop: 12 }}
        text={picked ? `${scrubDay(picked.day)}: ${picked.steps !== null ? `${picked.steps.toLocaleString()} steps` : 'no steps from your phone'}${picked.km ? ` · ${picked.km} km` : ''}${pickedWorkouts.length ? ` · ${pickedWorkouts.map((w) => workoutName(w.type).toLowerCase()).join(', ')}` : ''}` : null}
        idle={avg !== null ? `About ${avg.toLocaleString()} a day this week` : undefined}
      />
      <div {...scrub.bind} style={{ ...scrub.bind.style, display: 'flex', gap: 5, marginTop: 4 }} aria-label="Steps this week. Slide along to read each day.">
        {weekSteps.map(({ day, steps }, i) => {
          const frac = steps ? Math.min(1, steps / goal) : 0;
          const isToday = day === t;
          return (
            <div key={day} style={{ flex: 1, textAlign: 'center', ...scrubDim(scrub.active, i) }} title={steps !== null ? `${weekdayShort(day)}: ${steps.toLocaleString()}` : `${weekdayShort(day)}: no data`}>
              <div style={{ height: 34, borderRadius: 7, background: 'var(--surface-tint)', position: 'relative', overflow: 'hidden', outline: isToday ? '1.5px solid var(--accent)' : 'none', outlineOffset: 1 }}>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${frac * 100}%` }}
                  transition={springSnappy}
                  style={{ position: 'absolute', bottom: 0, width: '100%', background: steps !== null && steps >= goal ? 'var(--good)' : 'var(--accent)', opacity: 0.8 }}
                />
              </div>
              <p style={{ fontSize: 10, color: isToday ? 'var(--accent)' : 'var(--text-muted)', marginTop: 3, fontWeight: isToday ? 600 : 400 }}>
                {weekdayShort(day).slice(0, 1)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Compact sleep summary right alongside steps & workouts */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16, padding: '10px 12px', borderRadius: 'var(--r-md)', background: 'var(--surface-tint)' }}>
        <div style={{ width: 32, height: 32, borderRadius: 'var(--r-sm)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, #5e5ce6 15%, transparent)', color: '#5e5ce6' }}>
          <Icon name="Bed" size={16} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13.5, fontWeight: 500 }}>
            {latestNight
              ? `${latestNight.date === t ? 'Last night' : weekdayShort(latestNight.date)}: ${formatDuration(latestNight.minutes)}`
              : 'No sleep data yet'}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
            {latestNight
              ? `Bed ${latestNight.bedTime} → up ${latestNight.wakeTime}${latestNight.auto ? ' · from Health Connect' : ''}`
              : 'Make sure your watch or sleep app writes to Health Connect.'}
          </p>
        </div>
      </div>

      <p style={{ fontSize: 15, fontWeight: 500, marginTop: 18, marginBottom: 6 }}>Workouts this week</p>
      {recent.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>None yet. Any you record on your phone or watch show up here.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {recent.slice(0, 6).map((w, i) => (
            <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderTop: i ? '1px solid var(--line)' : 'none' }}>
              <div style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isOutdoorWorkout(w.type) ? 'var(--good-soft)' : 'var(--accent-soft)', color: isOutdoorWorkout(w.type) ? 'var(--good)' : 'var(--accent)' }}>
                <Icon name={isOutdoorWorkout(w.type) ? 'Shoe' : 'Activity'} size={17} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>{workoutName(w.type)}</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {w.date === t ? 'Today' : weekdayShort(w.date)} at {w.start}
                </p>
              </div>
              <p className="num" style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'right' }}>
                {w.minutes >= 60 ? formatDuration(w.minutes) : `${w.minutes} min`}
                {w.km ? <><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{w.km} km</span></> : null}
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
