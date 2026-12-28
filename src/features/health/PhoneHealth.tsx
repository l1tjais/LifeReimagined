// Steps and workouts, filled in from the phone's health data (Health Connect).
// Connecting happens here too: one button, then Android's own permission screen.
// On Windows the numbers still show (they come over with Wi-Fi sync), but
// connecting is only possible on the phone.
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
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
  DEFAULT_STEP_GOAL, askPhoneHealth, isOutdoorWorkout, openHealthConnect, phoneHealthBuiltIn,
  phoneHealthState, workoutName,
} from '../../lib/phoneHealth';
import type { PhoneHealthState } from '../../lib/phoneHealth';
import { formatDuration } from './HealthExtras';

const ago = (ms: number): string => {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h}h ago` : prettyDate(isoOf(new Date(ms)));
};

/** The one-line summary on the folded "Steps and workouts" row. */
export function movingSummary(stepDays: { date: string; steps: number }[], workouts: { date: string }[], connected: boolean): string {
  const t = todayISO();
  const steps = stepDays.find((s) => s.date === t)?.steps;
  const week = lastNDays(7);
  const count = workouts.filter((w) => week.includes(w.date)).length;
  if (steps === undefined && !count) return connected ? 'Waiting for your phone' : 'Fill in from your phone';
  const parts = [`${(steps ?? 0).toLocaleString()} steps today`];
  if (count) parts.push(`${count} workout${count === 1 ? '' : 's'} this week`);
  return parts.join(' · ');
}

export function MovingCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const ph = data.settings.phoneHealth;
  const connected = !!ph?.on;
  const [state, setState] = useState<PhoneHealthState>(phoneHealthBuiltIn() ? 'ready' : 'notHere');
  const [asking, setAsking] = useState(false);
  const [editGoal, setEditGoal] = useState(false);
  const goal = data.settings.stepGoal || DEFAULT_STEP_GOAL;
  const [goalDraft, setGoalDraft] = useState(String(goal));

  useEffect(() => {
    let alive = true;
    const check = () => { void phoneHealthState().then((s) => { if (alive) setState(s); }); };
    check();
    // Coming back after installing Health Connect or changing what it may share.
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
  }, []);

  const connect = async () => {
    hapticTap();
    setAsking(true);
    const ok = await askPhoneHealth();
    setAsking(false);
    if (!ok) {
      toast('Nothing was shared. You can allow it any time in Health Connect.');
      return;
    }
    update((d) => { d.settings.phoneHealth = { ...(d.settings.phoneHealth ?? {}), on: true }; });
    hapticSuccess();
    toast('Connected. Steps, sleep and workouts now fill in by themselves.');
    // The hook starts reading as soon as it sees "on"; this nudges it in case it already runs.
    window.setTimeout(() => window.dispatchEvent(new Event('lr:phone-health-sync')), 300);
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
  const today = data.stepDays.find((s) => s.date === t)?.steps ?? 0;
  const week = lastNDays(7);
  const weekSteps = week.map((day) => ({ day, steps: data.stepDays.find((s) => s.date === day)?.steps ?? null }));
  const withData = weekSteps.filter((x) => x.steps !== null);
  const avg = withData.length ? Math.round(withData.reduce((n, x) => n + (x.steps ?? 0), 0) / withData.length) : null;
  const recent = data.workouts.filter((w) => week.includes(w.date)).slice().reverse();
  const hasAny = data.stepDays.length > 0 || data.workouts.length > 0;

  // ---- Not connected yet ----
  if (!connected) {
    return (
      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 6 }}>Fill this in from your phone</p>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Your steps, last night&apos;s sleep and your workouts, without typing. They come from Health Connect,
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
        {hasAny && <StepsAndWorkouts today={today} goal={goal} avg={avg} weekSteps={weekSteps} recent={recent} />}
      </Card>
    );
  }

  // ---- Connected ----
  return (
    <Card style={{ padding: 20 }}>
      <StepsAndWorkouts
        today={today} goal={goal} avg={avg} weekSteps={weekSteps} recent={recent}
        onGoal={() => { setGoalDraft(String(goal)); setEditGoal(true); }}
      />

      {editGoal && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <NumberInput value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} autoFocus aria-label="Steps a day" />
          <Button onClick={saveGoal}>Save</Button>
        </div>
      )}

      <div style={{ borderTop: '1px solid var(--line)', marginTop: 16, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
            <button type="button" className="press" onClick={() => { hapticTap(); window.dispatchEvent(new Event('lr:phone-health-sync')); }} style={{ color: 'var(--accent)', fontWeight: 500 }}>
              Update now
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

function StepsAndWorkouts({ today, goal, avg, weekSteps, recent, onGoal }: {
  today: number; goal: number; avg: number | null;
  weekSteps: { day: string; steps: number | null }[];
  recent: { id: string; date: string; start: string; minutes: number; type: string; km?: number }[];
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
        text={picked ? `${scrubDay(picked.day)}: ${picked.steps !== null ? `${picked.steps.toLocaleString()} steps` : 'no steps from your phone'}${pickedWorkouts.length ? ` · ${pickedWorkouts.map((w) => workoutName(w.type).toLowerCase()).join(', ')}` : ''}` : null}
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
