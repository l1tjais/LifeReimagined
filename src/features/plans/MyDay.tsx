// Plans → My day: the whole day from sunrise to night as one timeline.
// Habits, meals, tasks and golden hour in time order, with a "Now" line.
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { buildDay, fmtMinute, nowHHMM, solarToday } from '../../lib/dayplan';
import type { DayItem } from '../../lib/dayplan';
import { tasksUpcoming } from '../../lib/selectors';
import { Icon, colorVar } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { useUI } from '../../lib/ui';

const KIND_LABEL: Record<DayItem['kind'], string> = { habit: 'Habit', meal: 'Meal', task: 'Plan', golden: 'Golden hour' };

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function Row({ i, idx, isNext, toggle, open }: { i: DayItem; idx: number; isNext: boolean; toggle: (i: DayItem) => void; open: (i: DayItem) => void }) {
  const checkable = i.kind === 'habit' || i.kind === 'task';
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(idx, 10) * 0.03 }}
      className={`lr-tl-row${i.done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
      style={{ ['--c' as string]: colorVar(i.color) }}
    >
      <span className="lr-tl-time">{i.minute !== null ? fmtMinute(i.minute) : ''}</span>
      <span className="lr-tl-node" />
      <div className="lr-tl-card">
        <button type="button" onClick={() => open(i)} className="lr-tl-main">
          <span className="lr-tl-tag">{KIND_LABEL[i.kind]}</span>
          <span className="lr-tl-title">{i.title}</span>
          {i.sub && <span className="lr-tl-sub">{i.sub}</span>}
        </button>
        {checkable ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.85 }}
            onClick={() => toggle(i)}
            aria-label={i.done ? `Mark ${i.title} not done` : `Mark ${i.title} done`}
            className="lr-tl-check"
          >
            <Icon name="Check" size={13} />
          </motion.button>
        ) : isNext && i.kind === 'golden' ? (
          <button type="button" onClick={() => open(i)} className="lr-tl-go">Go outside →</button>
        ) : (
          <Icon name={i.icon as IconName} size={17} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        )}
      </div>
    </motion.div>
  );
}

export function MyDay({ onAddTask }: { onAddTask: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const ui = useUI();
  const now = useMinuteClock();
  const t = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const items = useMemo(() => buildDay(data, now), [data, now]);
  const solar = solarToday(data, now);

  const timed = items.filter((i) => i.minute !== null);
  const anytime = items.filter((i) => i.minute === null);
  const nowIndex = timed.findIndex((i) => (i.minute ?? 0) > nowMin);
  const splitAt = nowIndex === -1 ? timed.length : nowIndex;
  const before = timed.slice(0, splitAt);
  const after = timed.slice(splitAt);
  const nextUp = after.find((i) => !i.done);

  const countable = items.filter((i) => i.kind !== 'golden');
  const doneCount = countable.filter((i) => i.done).length;
  const upcoming = tasksUpcoming(data).slice(0, 4);

  const sunPct = solar ? Math.max(0, Math.min(1, (nowMin - solar.sunriseMin) / (solar.sunsetMin - solar.sunriseMin))) : null;

  const toggle = (i: DayItem) => {
    if (i.habitId) {
      const id = i.habitId;
      if (i.done) {
        const removed = data.checks.filter((c) => c.habitId === id && c.date === t);
        update((d) => { d.checks = d.checks.filter((c) => !(c.habitId === id && c.date === t)); });
        hapticTap();
        toast(`Unchecked ${i.title}`, () => update((d) => { d.checks.push(...removed); }));
      } else {
        const entry = { id: uid(), habitId: id, date: t, at: nowHHMM() };
        update((d) => { d.checks.push(entry); });
        hapticSuccess();
        toast(`${i.title} done`, () => update((d) => { d.checks = d.checks.filter((c) => c.id !== entry.id); }));
      }
    } else if (i.taskId) {
      const id = i.taskId;
      const next = !i.done;
      update((d) => { const x = d.tasks.find((k) => k.id === id); if (x) x.done = next; });
      if (next) hapticSuccess(); else hapticTap();
      toast(next ? `Done: ${i.title}` : `Reopened ${i.title}`, () => update((d) => { const x = d.tasks.find((k) => k.id === id); if (x) x.done = !next; }));
    }
  };

  const open = (i: DayItem) => {
    hapticTap();
    ui.navigate(i.kind === 'meal' ? 'meals' : i.kind === 'golden' ? 'life' : i.kind === 'habit' ? 'health' : 'plans');
  };

  return (
    <div className="lr-myday">
      <div style={{ minWidth: 0 }}>
        {solar && sunPct !== null && (
          <div className="lr-sunbar">
            <span><Icon name="Sun" size={13} /> {fmtMinute(solar.sunriseMin)}</span>
            <div className="lr-sunbar-track">
              <motion.span
                className="lr-sunbar-sun"
                initial={false}
                animate={{ left: `${sunPct * 100}%` }}
                transition={{ type: 'spring', stiffness: 80, damping: 20 }}
              />
            </div>
            <span><Icon name="Moon" size={13} /> {fmtMinute(solar.sunsetMin)}</span>
          </div>
        )}

        <div className="lr-tl">
          {before.map((i, idx) => <Row key={i.id} i={i} idx={idx} isNext={nextUp?.id === i.id} toggle={toggle} open={open} />)}
          <div className="lr-tl-now"><span>Now · {fmtMinute(nowMin)}</span></div>
          {after.map((i, idx) => <Row key={i.id} i={i} idx={before.length + idx} isNext={nextUp?.id === i.id} toggle={toggle} open={open} />)}
          {after.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '6px 0 6px 2px' }}>Nothing else timed for today.</p>
          )}
        </div>

        {anytime.length > 0 && (
          <>
            <p className="eyebrow" style={{ margin: '18px 0 8px' }}>Any time today</p>
            <div className="lr-tl lr-tl-loose">
              {anytime.map((i, idx) => <Row key={i.id} i={i} idx={idx} isNext={nextUp?.id === i.id} toggle={toggle} open={open} />)}
            </div>
          </>
        )}
      </div>

      <aside className="lr-myday-side">
        <div className="lr-myday-summary">
          <p style={{ fontSize: 12.5, color: 'var(--text-on-dark-secondary)', fontWeight: 500 }}>Today so far</p>
          <p className="num" style={{ fontSize: 30, fontWeight: 680, letterSpacing: '-0.02em', marginTop: 2 }}>
            {doneCount}<span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-on-dark-secondary)' }}> of {countable.length} done</span>
          </p>
          <div style={{ height: 6, borderRadius: 9, background: 'rgba(255,255,255,0.14)', marginTop: 10, overflow: 'hidden' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${countable.length ? (doneCount / countable.length) * 100 : 0}%` }}
              style={{ height: '100%', borderRadius: 9, background: 'var(--hero-glow)' }}
            />
          </div>
          {nextUp && (
            <p style={{ fontSize: 12.5, color: 'var(--text-on-dark-secondary)', marginTop: 10 }}>
              Next: {nextUp.title}{nextUp.minute !== null ? ` at ${fmtMinute(nextUp.minute)}` : ''}
            </p>
          )}
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <p style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>Coming up</p>
          {upcoming.length === 0 ? (
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Nothing scheduled after today.</p>
          ) : (
            upcoming.map((k) => (
              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.title}</span>
                <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                  {k.date ? new Date(k.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }) : 'Someday'}{k.time ? ` ${k.time}` : ''}
                </span>
              </div>
            ))
          )}
        </div>

        <button type="button" className="lr-myday-add press" onClick={() => { hapticTap(); onAddTask(); }}>
          <Icon name="Plus" size={15} /> Add to my day
        </button>
      </aside>
    </div>
  );
}
