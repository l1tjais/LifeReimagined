import { motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, lastNDays, addDays, prettyDate } from '../../lib/date';
import { Button, Card, Chip, Icon, Ring } from '../../ui/bits';
import { springSnappy, springSoft } from '../../ui/motion';
import { Field, TextInput } from '../../ui/Sheet';
import { openUsageAccess, pauseAvailable, pauseStatus } from '../../lib/pauseGuard';

export function formatDuration(totalMin: number, compact = false): string {
  const rounded = Math.round(totalMin);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  const mm = String(m).padStart(2, '0');
  return compact ? `${h}h${mm}` : `${h}h ${mm}m`;
}

// ==================== Morning light ritual ====================
export function LightCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const today = data.lightChecks.find((l) => l.date === t);
  const now = new Date();
  const late = now.getHours() >= 10 && !today;
  // After about 4 pm the morning is long gone, so don't urge "grab what light you can now".
  const overForToday = now.getHours() >= 16 && !today;

  const log = (minutes: number) => {
    update((d) => {
      d.lightChecks = d.lightChecks.filter((l) => l.date !== t);
      d.lightChecks.push({ date: t, minutes: (today?.minutes ?? 0) + minutes });
    });
    toast(`+${minutes} min of morning light`);
  };

  const streak = useMemo(() => {
    let s = 0;
    let day = t;
    if (!data.lightChecks.some((l) => l.date === day)) day = addDays(day, -1);
    while (data.lightChecks.some((l) => l.date === day)) { s += 1; day = addDays(day, -1); }
    return s;
  }, [data.lightChecks, t]);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Morning light</p>
        {streak > 1 && <Chip tone="warn">{streak}-day streak</Chip>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <Ring value={Math.min(1, (today?.minutes ?? 0) / 15)} size={80} stroke={9} color="var(--sand)">
          <div style={{ textAlign: 'center' }}>
            <p className="num" style={{ fontSize: 17, fontWeight: 500 }}>{today?.minutes ?? 0}</p>
            <p style={{ fontSize: 9, color: 'var(--text-muted)' }}>min today</p>
          </div>
        </Ring>
        <div style={{ flex: 1 }}>
          {today ? (
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Done for today. Your body clock knows it's daytime. More is fine — step out again if you feel like it.
            </p>
          ) : overForToday ? (
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              The morning has passed. Tomorrow, try 10 minutes outside within an hour of waking up.
            </p>
          ) : late ? (
            <p style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.5 }}>
              It's past 10:00 — grab what light you can now. Tomorrow, aim for the first hour after waking.
            </p>
          ) : (
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Get outside within an hour of waking. It sets your energy for the whole day — and your sleep tonight.
            </p>
          )}
          {!overForToday && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <Button variant="ghost" onClick={() => log(5)}>5 min</Button>
            <Button onClick={() => log(15)}><Icon name="Sun" size={15} /> 15 min outside</Button>
          </div>}
        </div>
      </div>
    </Card>
  );
}

// ==================== Sleep window ====================
export function SleepCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const today = data.sleepLogs.find((s) => s.date === t);
  const goal = (data.settings.sleepGoalHours ?? 8) * 60;

  const [bed, setBed] = useState(today?.bedTime ?? '23:00');
  const [wake, setWake] = useState(today?.wakeTime ?? '07:00');
  const [open, setOpen] = useState(false);

  const mins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const sleepMinutes = () => {
    let diff = mins(wake) - mins(bed);
    if (diff <= 0) diff += 24 * 60; // slept past midnight
    return diff;
  };

  const save = () => {
    const minutes = sleepMinutes();
    update((d) => {
      d.sleepLogs = d.sleepLogs.filter((s) => s.date !== t);
      d.sleepLogs.push({ date: t, bedTime: bed, wakeTime: wake, minutes });
    });
    setOpen(false);
    toast(`Slept ${formatDuration(minutes)}`);
  };

  const openEditor = () => {
    setBed(today?.bedTime ?? '23:00');
    setWake(today?.wakeTime ?? '07:00');
    setOpen(true);
  };

  const last7 = lastNDays(7).map((day) => ({ day, log: data.sleepLogs.find((s) => s.date === day) }));
  const avg = (() => {
    const withData = last7.filter((x) => x.log);
    if (!withData.length) return null;
    return withData.reduce((s, x) => s + x.log!.minutes, 0) / withData.length;
  })();

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Sleep window</p>
        {avg !== null && (
          <Chip tone={avg >= goal - 30 ? 'good' : 'warn'}>
            avg {formatDuration(avg)}
          </Chip>
        )}
      </div>
      {today ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Ring value={Math.min(1, today.minutes / goal)} size={80} stroke={9} color={today.minutes >= goal - 30 ? 'var(--good)' : 'var(--warn)'}>
              <div style={{ textAlign: 'center' }}>
                <p className="num" style={{ fontSize: 16, fontWeight: 500 }}>{formatDuration(today.minutes, true)}</p>
                <p style={{ fontSize: 9, color: 'var(--text-muted)' }}>last night</p>
              </div>
            </Ring>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', flex: 1, lineHeight: 1.5 }}>
              Bed {today.bedTime} → up {today.wakeTime}. {today.minutes >= goal - 30 ? 'That\'s the foundation everything else stands on.' : 'A little short — tonight, protect the window.'}
              {today.auto && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>From your phone. Adjust it if it got something wrong.</span>}
            </p>
          </div>
        </>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
          Two taps: when you went to bed, when you got up. The trend does the talking.
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Button variant="ghost" onClick={openEditor}>{today ? 'Adjust' : 'Log last night'}</Button>
      </div>

      {/* 7-night mini bars */}
      <div style={{ display: 'flex', gap: 5, marginTop: 14 }}>
        {last7.map(({ day, log }) => {
          const frac = log ? Math.min(1, log.minutes / goal) : 0;
          return (
            <div key={day} style={{ flex: 1, textAlign: 'center' }} title={log ? formatDuration(log.minutes, true) : 'no data'}>
              <div style={{ height: 34, borderRadius: 7, background: 'var(--surface-tint)', position: 'relative', overflow: 'hidden' }}>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${frac * 100}%` }}
                  transition={springSnappy}
                  style={{ position: 'absolute', bottom: 0, width: '100%', background: log && log.minutes >= goal - 30 ? 'var(--good)' : 'var(--warn)' }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <SleepSheet
          bed={bed} wake={wake} setBed={setBed} setWake={setWake} onSave={save} onClose={() => setOpen(false)} />
      )}
    </Card>
  );
}

function SleepSheet({
  bed, wake, setBed, setWake, onSave, onClose,
}: {
  bed: string; wake: string; setBed: (v: string) => void; setWake: (v: string) => void;
  onSave: () => void; onClose: () => void;
}) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(20,26,38,0.35)',
        backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card-solid"
        style={{ width: '100%', maxWidth: 460, padding: 24, borderRadius: 'var(--r-lg) var(--r-lg) 0 0' }}
      >
        <h2 style={{ fontSize: 17, fontWeight: 500, marginBottom: 16 }}>Last night's sleep</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Went to bed">
            <TextInput type="time" value={bed} onChange={(e) => setBed(e.target.value)} />
          </Field>
          <Field label="Got up">
            <TextInput type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
          </Field>
        </div>
        <Button onClick={onSave} style={{ width: '100%', justifyContent: 'center' }}>Save sleep</Button>
      </div>
    </div>
  );
}

// ==================== Screen-honesty slider ====================
export function ScreenCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const today = data.screenLogs.find((s) => s.date === t);
  const [hours, setHours] = useState(today?.hours ?? 6);
  // 'phone': this phone fills it in; 'ask': it could, once usage access is on; 'hand': type it in (Windows, web).
  const [source, setSource] = useState<'phone' | 'ask' | 'hand'>('hand');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!pauseAvailable()) return;
    let alive = true;
    const check = () => {
      void pauseStatus().then((st) => { if (alive && st) setSource(st.usageAccess ? 'phone' : 'ask'); });
    };
    check();
    // Coming back from Android settings after turning usage access on.
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
  }, []);

  // Once the phone is allowed, fill in right away instead of waiting for the next round.
  useEffect(() => {
    if (source === 'phone') window.dispatchEvent(new Event('lr:screen-time-sync'));
  }, [source]);

  // Keep the slider in step with the number the phone keeps updating.
  useEffect(() => {
    if (!editing && today) setHours(today.hours);
  }, [today?.hours, editing]);

  const save = (h: number) => {
    update((d) => {
      d.screenLogs = d.screenLogs.filter((s) => s.date !== t);
      d.screenLogs.push({ date: t, hours: h });
    });
    setEditing(false);
    toast('Seen honestly. That\'s the whole trick.');
  };

  const usePhone = () => {
    update((d) => { d.screenLogs = d.screenLogs.filter((s) => !(s.date === t && !s.auto)); });
    window.dispatchEvent(new Event('lr:screen-time-sync'));
    setEditing(false);
  };

  // 7-day trend
  const last7 = lastNDays(7).map((d) => data.screenLogs.find((s) => s.date === d)?.hours ?? null);
  const withData = last7.filter((x): x is number => x !== null);
  const avg = withData.length ? withData.reduce((s, x) => s + x, 0) / withData.length : null;

  const fromPhone = source === 'phone' && (!today || today.auto);
  const showSlider = !fromPhone || editing;
  const max = Math.max(12, Math.ceil(hours));

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Screen honesty</p>
        {avg !== null && <Chip tone={avg <= 6 ? 'good' : 'warn'}>avg {avg.toFixed(1)}h/day</Chip>}
      </div>

      {fromPhone && !editing && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="num" style={{ fontSize: 30, fontWeight: 500 }}>{today ? `${today.hours.toFixed(1)}h` : '0h'}</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>on your phone today</span>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>
            Your phone counts this for you and it updates as the day goes.
          </p>
          <button
            type="button" className="press" onClick={() => setEditing(true)}
            style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 500, marginTop: 10 }}
          >
            Add time on other screens
          </button>
        </>
      )}

      {source === 'phone' && today && !today.auto && !editing && (
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>
          You set today to {today.hours}h by hand.{' '}
          <button type="button" className="press" onClick={usePhone} style={{ color: 'var(--accent)', fontWeight: 500 }}>
            Use the phone&apos;s count instead
          </button>
        </p>
      )}

      {showSlider && (
        <>
          {today && source !== 'phone' && <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>Logged today: {today.hours}h — adjust below if the evening changed things.</p>}
          {editing && source === 'phone' && <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>Set your whole day, PC and TV included. The phone&apos;s count won&apos;t change it after this.</p>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <input
              type="range" min={0} max={max} step={0.5} value={hours}
              onChange={(e) => { setEditing(true); setHours(parseFloat(e.target.value)); }}
              style={{ flex: 1, accentColor: 'var(--accent)' }}
            />
            <span className="num" style={{ fontSize: 19, fontWeight: 500, minWidth: 52, textAlign: 'right' }}>{hours.toFixed(1)}h</span>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button
              onClick={() => save(hours)}
              style={{ flex: 1, justifyContent: 'center' }}
              variant={hours <= 6 ? 'primary' : 'ghost'}
            >
              {hours <= 6 ? 'Own it — log it' : 'Log it anyway'}
            </Button>
            {fromPhone && editing && (
              <Button variant="ghost" onClick={() => { setEditing(false); if (today) setHours(today.hours); }}>Cancel</Button>
            )}
          </div>
        </>
      )}

      {source === 'ask' && (
        <button
          type="button" className="press" onClick={() => void openUsageAccess()}
          style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--accent)', fontWeight: 500, marginTop: 12 }}
        >
          <Icon name="DeviceDesktop" size={14} /> Let your phone fill this in (turn on usage access)
        </button>
      )}

      <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 10 }}>
        No judgment here — the number is just information. Seeing it daily is what changes it.
      </p>
    </Card>
  );
}

// ==================== Year-in-pixels mosaic ====================
export function YearMosaic() {
  const { data } = useStore();
  const t = todayISO();
  const [offset, setOffset] = useState(0); // 0 = current month, -1 = last month...
  const [selected, setSelected] = useState<string | null>(null);

  const now = new Date();
  const view = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = view.getFullYear();
  const m = view.getMonth();
  const firstDay = new Date(y, m, 1).getDay(); // 0 Sun
  const dim = new Date(y, m + 1, 0).getDate();
  const monthName = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m];

  const cells: (string | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) cells.push(`${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);

  const dayInfo = (iso: string) => {
    const r = data.ratings.find((x) => x.date === iso);
    return { rating: r?.rating ?? 0, note: r?.note };
  };

  const sel = selected ? dayInfo(selected) : null;

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <button onClick={() => { setOffset((o) => o - 1); setSelected(null); }} className="press lr-monthnav" aria-label="Previous month"><Icon name="ChevronRight" size={16} style={{ transform: 'rotate(180deg)' }} /></button>
        <p style={{ fontSize: 15, fontWeight: 500 }}>{monthName} {y}</p>
        <button
          onClick={() => { setOffset((o) => Math.min(0, o + 1)); setSelected(null); }}
          className="press lr-monthnav"
          disabled={offset >= 0}
          aria-label="Next month"
        >
          <Icon name="ChevronRight" size={16} />
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 5 }}>
        {cells.map((iso, i) => {
          if (!iso) return <div key={`e${i}`} />;
          const info = dayInfo(iso);
          const isToday = iso === t;
          const isFuture = iso > t;
          return (
            <motion.button
              key={iso}
              whileHover={{ scale: 1.18 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => setSelected(iso === selected ? null : iso)}
              disabled={isFuture}
              title={`${iso}: ${info.rating ? `${info.rating}/5` : 'not logged'}`}
              style={{
                aspectRatio: '1', borderRadius: 8,
                background: info.rating === 0 ? 'var(--surface-tint)'
                  : info.rating <= 2 ? 'var(--bad-soft)' : info.rating === 3 ? 'var(--warn-soft)' : 'var(--good-soft)',
                border: isToday ? '1.5px solid var(--accent)' : selected === iso ? '1.5px solid var(--text)' : '1px solid transparent',
                color: info.rating >= 4 ? 'var(--good)' : info.rating === 3 ? 'var(--warn)' : info.rating > 0 ? 'var(--bad)' : 'var(--text-muted)',
                fontSize: 10.5, fontWeight: 500, cursor: isFuture ? 'default' : 'pointer', opacity: isFuture ? 0.35 : 1,
              }}
            >
              {info.rating > 0 ? info.rating : new Date(iso + 'T12:00:00').getDate()}
            </motion.button>
          );
        })}
      </div>
      {sel && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={springSoft}
          style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}
        >
          <p style={{ fontSize: 13, fontWeight: 500 }}>{prettyDate(selected!)} {sel.rating > 0 && <span style={{ color: 'var(--sand)' }}>· {'★'.repeat(sel.rating)}</span>}</p>
          {sel.note
            ? <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4, fontStyle: 'italic' }}>“{sel.note}”</p>
            : <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>No note that day.</p>}
        </motion.div>
      )}
      <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 12 }}>
        Your remake, one pixel per day. Tap any day for the story.
      </p>
    </Card>
  );
}

// ==================== Energy insights — the correlation engine ====================
export function InsightsCard() {
  const { data } = useStore();
  const days = lastNDays(30);

  const points = days.map((day) => {
    const dayEnergy = data.energy.filter((e) => e.date === day);
    const energy = dayEnergy.length
      ? dayEnergy.reduce((s, e) => s + e.level, 0) / dayEnergy.length
      : null;
    return {
      day,
      energy,
      outdoor: data.outdoor.filter((o) => o.date === day).reduce((s, o) => s + o.minutes, 0),
      sleep: data.sleepLogs.find((s) => s.date === day)?.minutes ?? null,
      screens: data.screenLogs.find((s) => s.date === day)?.hours ?? null,
      keystone: (() => {
        const k = data.habits.find((h) => h.keystone);
        return k ? data.checks.some((c) => c.habitId === k.id && c.date === day) : null;
      })(),
    };
  }).filter((p) => p.energy !== null);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);

  const insight = useMemo(() => {
    if (points.length < 6) return null;
    const withOut = points.filter((p) => p.outdoor >= 20).map((p) => p.energy as number);
    const withoutOut = points.filter((p) => p.outdoor < 20).map((p) => p.energy as number);
    const a = avg(withOut); const b = avg(withoutOut);
    if (a !== null && b !== null && withOut.length >= 3 && withoutOut.length >= 3 && a - b >= 0.4) {
      return { text: `Days with 20+ min outside: energy ${a.toFixed(1)}. Days without: ${b.toFixed(1)}. That's your own data talking.`, tone: 'good' as const };
    }
    const withScreens = points.filter((p) => p.screens !== null && p.screens <= 6).map((p) => p.energy as number);
    const highScreens = points.filter((p) => p.screens !== null && p.screens > 6).map((p) => p.energy as number);
    const sa = avg(withScreens); const sb = avg(highScreens);
    if (sa !== null && sb !== null && withScreens.length >= 3 && highScreens.length >= 3 && sa - sb >= 0.4) {
      return { text: `Screen days over 6h: energy ${sb.toFixed(1)}. Under 6h: ${sa.toFixed(1)}. Your attention is worth protecting.`, tone: 'accent' as const };
    }
    const keystoneOn = points.filter((p) => p.keystone === true).map((p) => p.energy as number);
    const keystoneOff = points.filter((p) => p.keystone === false).map((p) => p.energy as number);
    const ka = avg(keystoneOn); const kb = avg(keystoneOff);
    if (ka !== null && kb !== null && keystoneOn.length >= 3 && keystoneOff.length >= 3 && ka - kb >= 0.3) {
      return { text: `On keystone days (walk first): energy ${ka.toFixed(1)} vs ${kb.toFixed(1)}. The first domino matters.`, tone: 'good' as const };
    }
    return null;
  }, [points]);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>What actually drives your energy</p>
        <Chip>{points.length} days of data</Chip>
      </div>
      {insight ? (
        <p style={{ fontSize: 14, lineHeight: 1.6, color: insight.tone === 'good' ? 'var(--good)' : 'var(--accent)' }}>
          {insight.text}
        </p>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          {points.length < 6
            ? <>Log {6 - points.length} more day{6 - points.length === 1 ? '' : 's'} of energy and this card starts finding the patterns in <em>your</em> life. No generic advice, just your own numbers.</>
            : <>No clear pattern yet. Keep logging energy, time outside, sleep and screens; as soon as one of them clearly lines up with your better days, it shows up here.</>}
        </p>
      )}
    </Card>
  );
}
