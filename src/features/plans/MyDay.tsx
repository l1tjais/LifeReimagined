// Plans → My day: the whole day from sunrise to night as one timeline.
// Habits, meals, tasks and golden hour in time order, with a "Now" line.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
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
import { hapticSuccess, hapticTap, hapticTick } from '../../lib/native';
import { useUI } from '../../lib/ui';
import { feelsStuck, freeGaps, snapMinute } from './planLogic';
import type { FreeGap } from './planLogic';
import { MoveOnCard } from './MoveOn';
import type { SchoolClass, Task } from '../../types';
import { schoolDay } from './schoolLogic';

// How far ahead the timeline shows before the rest folds into "more later".
const AHEAD_MIN = 4 * 60;
const MIN_SHOWN = 4;

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const HOLD_MS = 380;
const PX_PER_STEP = 14; // one quarter hour per 14 px of finger travel

/**
 * Hold a plan, then slide it up or down to change its time in 15-minute steps.
 * A quick swipe still scrolls the page; only a still hold picks it up.
 */
function useHoldToMove(enabled: boolean, base: number, onDrop: (minute: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ y: number; timer: number | null; dragging: boolean; id: number; justDropped: boolean }>({ y: 0, timer: null, dragging: false, id: 0, justDropped: false });
  const [dy, setDy] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const last = useRef<number | null>(null);

  // While holding, stop the page from scrolling under the finger.
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const stop = (e: TouchEvent) => { if (st.current.dragging) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, [enabled]);

  const reset = () => {
    if (st.current.timer) window.clearTimeout(st.current.timer);
    st.current.timer = null;
    st.current.dragging = false;
    setDy(null); setPreview(null); last.current = null;
  };

  if (!enabled) return { ref, handlers: {}, dragging: false, dy: 0, preview: null as number | null, swallowClick: () => false };

  const handlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      st.current.y = e.clientY;
      st.current.id = e.pointerId;
      const target = e.currentTarget;
      st.current.timer = window.setTimeout(() => {
        st.current.dragging = true;
        try { target.setPointerCapture(st.current.id); } catch { /* already gone */ }
        hapticTap();
        setDy(0); setPreview(base); last.current = base;
      }, HOLD_MS);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const moved = e.clientY - st.current.y;
      if (!st.current.dragging) {
        if (Math.abs(moved) > 8 && st.current.timer) { window.clearTimeout(st.current.timer); st.current.timer = null; }
        return;
      }
      const m = snapMinute(base + Math.round(moved / PX_PER_STEP) * 15);
      setDy(moved);
      if (m !== last.current) { last.current = m; setPreview(m); hapticTick(); }
    },
    onPointerUp: () => {
      const was = st.current.dragging;
      const m = last.current;
      reset();
      if (was && m !== null) {
        st.current.justDropped = true;
        window.setTimeout(() => { st.current.justDropped = false; }, 50);
        if (m !== base) onDrop(m);
      }
    },
    onPointerCancel: reset,
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  };
  return { ref, handlers, dragging: dy !== null, dy: dy ?? 0, preview, swallowClick: () => st.current.justDropped };
}

function Row({ i, idx, isNext, toggle, open, step, stuck, onSmaller, onRetime, base, classes, nowMin }: {
  i: DayItem; idx: number; isNext: boolean; toggle: (i: DayItem) => void; open: (i: DayItem) => void;
  step?: string; stuck?: boolean; onSmaller?: () => void; onRetime?: (i: DayItem, minute: number) => void; base: number;
  classes?: SchoolClass[]; nowMin?: number;
}) {
  const checkable = i.kind === 'habit' || i.kind === 'task';
  const movable = i.kind === 'task' && !i.done && !!onRetime;
  const hold = useHoldToMove(movable, i.minute ?? base, (m) => onRetime?.(i, m));
  const shownMin = hold.preview ?? i.minute;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(idx, 10) * 0.03 }}
      className={`lr-tl-row${i.done ? ' is-done' : ''}${isNext ? ' is-next' : ''}${hold.dragging ? ' is-held' : ''}${movable ? ' is-movable' : ''}`}
      style={{ ['--c' as string]: colorVar(i.color), ['--dy' as string]: `${hold.dy}px` }}
    >
      <span className="lr-tl-time">{shownMin !== null ? fmtMinute(shownMin) : ''}</span>
      <span className="lr-tl-node" />
      <div className="lr-tl-card" ref={hold.ref} {...hold.handlers}>
        <button type="button" onClick={() => { if (!hold.swallowClick()) open(i); }} className="lr-tl-main">
          {hold.dragging && <span className="lr-tl-tag">Move to {fmtMinute(shownMin ?? 0)}</span>}
          <span className="lr-tl-title">{i.title}</span>
          {step ? <span className="lr-tl-sub"><Icon name="Shoe" size={11} /> First: {step}</span> : i.sub && <span className="lr-tl-sub">{i.sub === 'Carried over' ? 'From before' : i.sub}</span>}
          {classes && classes.length > 0 && !i.done && (
            <span className="lr-tl-classes">
              {classes.map((c) => {
                const on = nowMin !== undefined && c.start <= fmtMinute(nowMin) && fmtMinute(nowMin) < c.end;
                const past = nowMin !== undefined && c.end <= fmtMinute(nowMin);
                return (
                  <span key={c.id} className={`lr-tl-class${on ? ' is-on' : ''}${past ? ' is-past' : ''}`} style={{ ['--cc' as string]: colorVar(c.color) }}>
                    {c.start} {c.subject}
                  </span>
                );
              })}
            </span>
          )}
        </button>
        {stuck && onSmaller && (
          <button type="button" onClick={onSmaller} className="lr-tl-smaller press" aria-label={`Make ${i.title} smaller`}>
            <Icon name="Shoe" size={14} /> Smaller
          </button>
        )}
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

function FreeRow({ g, idx, onAdd }: { g: FreeGap; idx: number; onAdd: (g: FreeGap) => void }) {
  const [added, setAdded] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(idx, 10) * 0.03 }}
      className="lr-tl-row is-free"
      style={{ ['--c' as string]: 'var(--good)' }}
    >
      <span className="lr-tl-time">{fmtMinute(g.start)}</span>
      <span className="lr-tl-node" />
      <div className="lr-tl-card lr-tl-free">
        <span className="lr-tl-free-icon"><Icon name={g.idea.icon} size={16} /></span>
        <div className="lr-tl-main">
          <span className="lr-tl-title">Free until {fmtMinute(g.end)}</span>
          <span className="lr-tl-sub">{g.idea.title}?</span>
        </div>
        {added ? (
          <span className="lr-tl-go" style={{ color: 'var(--text-muted)' }}>Added</span>
        ) : (
          <button type="button" className="lr-pill sm press" onClick={() => { setAdded(true); onAdd(g); }}>Add</button>
        )}
      </div>
    </motion.div>
  );
}

export function MyDay({ onAddTask, onSmaller, onOpenSchool }: { onAddTask: () => void; onSmaller?: (t: Task) => void; onOpenSchool?: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const ui = useUI();
  const now = useMinuteClock();
  const [showEarlier, setShowEarlier] = useState(false);
  const [showLater, setShowLater] = useState(false);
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

  const countable = items.filter((i) => i.kind !== 'golden' && i.kind !== 'school');
  const doneCount = countable.filter((i) => i.done).length;
  const upcoming = tasksUpcoming(data).slice(0, 4);
  const gaps = useMemo(() => freeGaps(data, now), [data, now]);
  const nowSnap = snapMinute(nowMin + 7);
  const taskOf = (i: DayItem) => (i.taskId ? data.tasks.find((k) => k.id === i.taskId) : undefined);

  const retime = (i: DayItem, minute: number) => {
    const k = taskOf(i);
    if (!k) return;
    const before = { date: k.date, time: k.time };
    update((d) => { const x = d.tasks.find((y) => y.id === k.id); if (x) { x.time = fmtMinute(minute); x.date = t; } });
    hapticSuccess();
    toast(`${k.title} moved to ${fmtMinute(minute)}`, () => update((d) => { const x = d.tasks.find((y) => y.id === k.id); if (x) { x.date = before.date; x.time = before.time; } }));
  };

  const addFree = (g: FreeGap) => {
    const entry = { id: uid(), title: g.idea.title, date: t, time: fmtMinute(g.start), done: false, area: 'personal' as const };
    update((d) => { d.tasks.push(entry); });
    hapticSuccess();
    toast(`Added at ${fmtMinute(g.start)}`, () => update((d) => { d.tasks = d.tasks.filter((x) => x.id !== entry.id); }));
  };

  // The rest of the day, with free stretches slotted in where they start.
  type Entry = { kind: 'item'; i: DayItem } | { kind: 'free'; g: FreeGap };
  const afterEntries: Entry[] = [
    ...after.map((i) => ({ kind: 'item' as const, i })),
    ...gaps.map((g) => ({ kind: 'free' as const, g })),
  ].sort((a, b) => (a.kind === 'item' ? a.i.minute ?? 0 : a.g.start) - (b.kind === 'item' ? b.i.minute ?? 0 : b.g.start) || (a.kind === 'free' ? -1 : 1));

  // Earlier today: what's done, or already past and can't be ticked, folds into one line.
  // Anything you can still tick stays in view.
  const isCheckable = (i: DayItem) => i.kind === 'habit' || i.kind === 'task';
  const earlierFolded = before.filter((i) => i.done || !isCheckable(i));
  const earlierOpen = before.filter((i) => !(i.done || !isCheckable(i)));
  const earlierDone = earlierFolded.filter((i) => i.done).length;
  const earlierLabel = earlierDone === earlierFolded.length
    ? `${earlierDone} done earlier`
    : `${earlierFolded.length} earlier${earlierDone ? ` · ${earlierDone} done` : ''}`;

  // Later: the next few hours show, the rest is one tap.
  const startOf = (e: Entry) => (e.kind === 'item' ? e.i.minute ?? 0 : e.g.start);
  const cut = Math.max(MIN_SHOWN, afterEntries.filter((e) => startOf(e) < nowMin + AHEAD_MIN).length);
  const laterShown = showLater ? afterEntries : afterEntries.slice(0, cut);
  const laterHidden = afterEntries.length - cut;
  const laterWord = afterEntries.slice(cut).every((e) => startOf(e) >= 17 * 60) ? 'tonight' : 'later';

  const school = useMemo(() => schoolDay(data, t), [data, t]);
  const rowProps = (i: DayItem) => {
    const k = taskOf(i);
    return {
      classes: i.kind === 'school' ? school?.classes : undefined,
      nowMin,
      step: k?.firstStep,
      stuck: k ? feelsStuck(k, t) : false,
      onSmaller: k && onSmaller ? () => onSmaller(k) : undefined,
      onRetime: retime,
      base: nowSnap,
    };
  };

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
    if (i.kind === 'school' && onOpenSchool) { onOpenSchool(); return; }
    ui.navigate(i.kind === 'meal' ? 'meals' : i.kind === 'golden' ? 'life' : i.kind === 'habit' ? 'health' : 'plans');
  };

  return (
    <div className="lr-myday">
      <div style={{ minWidth: 0 }}>
        <MoveOnCard now={now} />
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
          {earlierFolded.length > 0 && (
            <button type="button" className="lr-tl-fold press" aria-expanded={showEarlier} onClick={() => { hapticTap(); setShowEarlier((v) => !v); }}>
              {earlierDone > 0 && <Icon name="Check" size={15} style={{ color: 'var(--good)' }} />}
              {earlierLabel}
              <Icon name={showEarlier ? 'ChevronUp' : 'ChevronDown'} size={14} />
            </button>
          )}
          {(showEarlier ? before : earlierOpen).map((i, idx) => <Row key={i.id} i={i} idx={idx} isNext={nextUp?.id === i.id} toggle={toggle} open={open} {...rowProps(i)} />)}
          <div className="lr-tl-now"><span>Now · {fmtMinute(nowMin)}</span></div>
          {laterShown.map((e, idx) => e.kind === 'item'
            ? <Row key={e.i.id} i={e.i} idx={idx} isNext={nextUp?.id === e.i.id} toggle={toggle} open={open} {...rowProps(e.i)} />
            : <FreeRow key={`free-${e.g.start}`} g={e.g} idx={idx} onAdd={addFree} />)}
          {afterEntries.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '6px 0 6px 2px' }}>Nothing else timed for today.</p>
          )}
        </div>
        {laterHidden > 0 && (
          <button type="button" className="lr-tl-more press" aria-expanded={showLater} onClick={() => { hapticTap(); setShowLater((v) => !v); }}>
            {showLater ? 'Show less' : `${laterHidden} more ${laterWord}`}
            <Icon name={showLater ? 'ChevronUp' : 'ChevronDown'} size={14} />
          </button>
        )}

        {anytime.length > 0 && (
          <>
            <p className="eyebrow" style={{ margin: '18px 0 8px' }}>Any time today</p>
            <div className="lr-tl lr-tl-loose">
              {anytime.map((i, idx) => <Row key={i.id} i={i} idx={idx} isNext={nextUp?.id === i.id} toggle={toggle} open={open} {...rowProps(i)} />)}
            </div>
          </>
        )}
        {items.some((i) => i.kind === 'task' && !i.done) && (
          <p className="lr-tl-hint"><Icon name="Clock" size={12} /> Hold a plan, then slide it up or down to change its time.</p>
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
