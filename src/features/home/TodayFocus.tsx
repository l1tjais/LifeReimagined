// "One focus" Today layout: a big "Do this now" tile with nested activity
// rings, a Later-today list, ring tiles, this month's spending and tonight's
// dinner. Data comes from the store; nothing here keeps its own records.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { useStore } from '../../lib/store';
import { money } from '../../lib/format';
import { isPastSunset, lastNDays, parseHHMM, todayISO } from '../../lib/date';
import { AllDone } from './TodaySky';
import { buildDay, fmtMinute, isSleepHabit, solarToday } from '../../lib/dayplan';
import type { DayItem } from '../../lib/dayplan';
import { monthlySafeSummary, txThisMonth, upcomingBills } from '../../lib/selectors';
import { Icon, colorVar } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { springControl, springSoft } from '../../ui/motion';
import { hapticTap } from '../../lib/native';
import { CUES } from '../../lib/sound';
import { cheer, forgetCelebrated, markCelebrated, notCelebrated, whenInView } from '../../lib/celebrate';
import { RingBurst } from '../../ui/RingBurst';
import { requestPlansView } from '../../lib/ui';
import { useToast } from '../../ui/Toast';
import { placeSettings, resumeAutoPlace, setPlaceManually } from '../../lib/place';
import type { ContextMode } from '../../types';
import type { TabId } from '../../app/Shell';
import { featureOn, suggestionOn } from '../../lib/features';
import { MEALS_VIEW_KEY, readyNow } from '../meals/kitchenLogic';
import { energyForecast, experimentDay, hoursLine, bestHours, inBestHours, isHardTask, thenAndNow, tileNudge, triggerNow, whatHelped } from '../about/learnMore';
import { chapterBoost, chapterName, currentChapter, endedChapter, openChapter, stepForToday } from '../chapters/chapterLogic';
import { TO_CLEAR, chapterNumber, goalStates, isCleared, nextNumber, starText } from '../chapters/chapterGoals';
import { freeStretch, goalBoosts, hardMoment, inBestTime, inLowPart, learn, liftFor, likedPlace, nextQuestion, slipDay, slippingHabits, spendDay } from '../about/learn';

// ---------- Rings ----------
/** celebrate: false for rings that start full or aren't a goal (money left, energy), so they never burst. */
export interface RingSpec { value: number; color: string; key: string; celebrate?: boolean }

// How long a ring takes to fill. The burst and its bell play the moment the fill lands.
const FILL_S = 0.7;

export function NestedRings({ rings, size, stroke, gap = 4, track }: {
  rings: RingSpec[]; size: number; stroke: number; gap?: number; track?: string;
}) {
  const reduced = Boolean(useReducedMotion());
  const [big, setBig] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const goals = rings.filter((r) => r.celebrate !== false);
  const winKey = `win:${goals.map((r) => r.key).sort().join('+')}`;
  const allClosed = goals.length >= 2 && goals.every((r) => r.value >= 1);
  const latest = useRef({ allClosed, winKey });
  latest.current = { allClosed, winKey };
  // Every goal ring closed: one big win a day, with its own sound and a bigger burst.
  // It waits for the last ring to finish filling, and for you to be looking.
  const lastDelay = 0.1 + Math.max(0, rings.length - 1) * 0.08;
  useEffect(() => {
    if (!allClosed || !notCelebrated(winKey)) return;
    return whenInView(() => svgRef.current, (reduced ? 0.15 : lastDelay + FILL_S) * 1000 + 30, () => {
      if (!markCelebrated(winKey)) return;
      cheer(true);
      if (!reduced) setBig((n) => n + 1);
    });
  }, [allClosed, winKey, lastDelay, reduced]);
  // One ring closed: its bell, unless the big win is about to play instead.
  const onClosed = useCallback(() => {
    const l = latest.current;
    if (l.allClosed && notCelebrated(l.winKey)) return;
    cheer(false);
  }, []);
  const cx = size / 2;
  return (
    <svg ref={svgRef} width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', transform: 'rotate(-90deg)', flexShrink: 0, overflow: 'visible' }} aria-hidden>
      {rings.map((r, i) => {
        const radius = size / 2 - stroke / 2 - i * (stroke + gap);
        if (radius <= stroke / 2) return null;
        return <RingArc key={r.key} spec={r} size={size} radius={radius} stroke={stroke} track={track} delay={0.1 + i * 0.08} reduced={reduced} onClosed={onClosed} />;
      })}
      {big > 0 && <RingBurst key={big} cx={cx} radius={size / 2 - stroke / 2} stroke={stroke} colors={[...goals.map((r) => r.color), '#ffffff']} big />}
    </svg>
  );
}

// One ring. It fills smoothly and, the moment it closes, pops and throws a few sparks in time with a bell.
// A ring closed somewhere else (on Health, or by the phone's step count) still gets its moment the next time you see it.
function RingArc({ spec, size, radius, stroke, track, delay, reduced, onClosed }: {
  spec: RingSpec; size: number; radius: number; stroke: number; track?: string; delay: number; reduced: boolean; onClosed: () => void;
}) {
  const c = 2 * Math.PI * radius;
  const v = Math.max(0, Math.min(1, spec.value));
  const closed = v >= 1;
  const goal = spec.celebrate !== false;
  const [burst, setBurst] = useState(0);
  const gRef = useRef<SVGGElement>(null);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  useEffect(() => {
    if (!goal) return;
    if (!closed) { forgetCelebrated(spec.key); return; }
    if (!notCelebrated(spec.key)) return;
    return whenInView(() => gRef.current, (reduced ? 0.15 : delay + FILL_S) * 1000, () => {
      if (!markCelebrated(spec.key)) return;
      if (!reduced) setBurst((n) => n + 1);
      closedRef.current();
    });
  }, [closed, goal, spec.key, delay, reduced]);
  const cx = size / 2;
  const [, b2, b3] = CUES.ring;
  const gid = `rg${useId().replace(/:/g, '')}`;
  return (
    <g ref={gRef}>
      <RingGradient id={gid} color={spec.color} />
      <circle cx={cx} cy={cx} r={radius} fill="none" strokeWidth={stroke} style={{ stroke: track ?? spec.color, opacity: track ? 1 : 0.18 }} />
      <motion.circle
        className="lr-ring-arc"
        cx={cx} cy={cx} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round"
        style={{ stroke: spec.color, opacity: v === 0 ? 0 : 1, transformOrigin: `${cx}px ${cx}px`, ['--ring-grad' as string]: `url(#${gid})` }}
        strokeDasharray={c}
        initial={reduced ? false : { strokeDashoffset: c }}
        // The pop bounces on the bell's notes: up on the first, a small dip, up again on the last.
        animate={burst ? { strokeDashoffset: c * (1 - v), scale: [1, 1.07, 1, 1.045, 1] } : { strokeDashoffset: c * (1 - v) }}
        transition={reduced ? { duration: 0 } : {
          strokeDashoffset: { duration: FILL_S, ease: [0.3, 0.9, 0.35, 1], delay },
          scale: { duration: 0.5, ease: 'easeOut', times: [0, 0.1, b2 / 0.5, b3 / 0.5, 1] },
        }}
      />
      {burst > 0 && (
        <motion.circle
          key={`glow${burst}`}
          cx={cx} cy={cx} r={radius} fill="none" strokeWidth={stroke}
          style={{ stroke: spec.color, transformOrigin: `${cx}px ${cx}px` }}
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.55, 0], scale: [1, 1.04, 1.2] }}
          transition={{ duration: 0.75, ease: 'easeOut', delay: b3 }}
        />
      )}
      {burst > 0 && <RingBurst key={burst} cx={cx} radius={radius} stroke={stroke} colors={[spec.color, '#ffffff', spec.color]} />}
    </g>
  );
}

// ---------- "Do this now" ----------
export interface FocusSuggestion {
  key: string;
  label: string;
  title: string;
  body: string;
  icon: IconName;
  cta: string;
  onAction: () => void;
}

export interface HeroRing extends RingSpec { label: string; value: number; text: ReactNode; sub?: string; onClick?: () => void }

export function FocusHero({ suggestions, rings, onOpenDay, onShown, onSkip }: {
  suggestions: FocusSuggestion[];
  /** "Something else" was tapped on this suggestion. */
  onSkip?: (key: string) => void;
  rings: HeroRing[];
  onOpenDay: () => void;
  /** Tells Today what the big tile shows, so the same thing isn't listed again below. */
  onShown?: (title: string | null) => void;
}) {
  const [idx, setIdx] = useState(0);
  const s = suggestions[idx % Math.max(1, suggestions.length)];
  const shownTitle = s?.title ?? null;
  useEffect(() => { onShown?.(shownTitle); }, [shownTitle, onShown]);
  const many = suggestions.length > 1;
  const { data } = useStore();
  const canOpenDay = featureOn(data, 'plans');

  return (
    <div className="lr-hero">
      <div aria-hidden className="lr-hero-glow" />
      <div className="lr-hero-main">
        <AnimatePresence mode="wait" initial={false}>
          {s && (
            <motion.div
              key={s.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
            >
              <p className="lr-hero-label"><Icon name={s.icon} size={14} /> {s.label}</p>
              <h2 className="lr-hero-title">{s.title}</h2>
              <p className="lr-hero-body">{s.body}</p>
            </motion.div>
          )}
        </AnimatePresence>
        <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
          {s && (
            <motion.button type="button" whileTap={{ scale: 0.96 }} transition={springControl} className="lr-hero-cta" onClick={() => { hapticTap(); s.onAction(); }}>
              {s.cta}
            </motion.button>
          )}
          {(many || canOpenDay) && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={springControl}
              className="lr-hero-ghost"
              onClick={() => { hapticTap(); if (many) { if (s) onSkip?.(s.key); setIdx((i) => (i + 1) % suggestions.length); } else onOpenDay(); }}
            >
              {many ? 'Something else' : featureOn(data, 'plans.myDay') ? 'See my day' : 'See my list'}
            </motion.button>
          )}
        </div>
      </div>

      {rings.length > 0 && <div className="lr-hero-rings">
        <div className="lr-hero-ringsvg">
          <NestedRings rings={rings} size={186} stroke={17} />
        </div>
        <div className="lr-hero-legend">
          {rings.map((r) => (
            <button key={r.key} type="button" onClick={r.onClick} className="press lr-hero-legend-item">
              <span className="lr-hero-dot" style={{ background: r.color }} />
              <span style={{ minWidth: 0 }}>
                <span className="lr-hero-legend-label">{r.label}</span>
                <span className="lr-hero-legend-value num">{r.text}</span>
                {r.sub && <span className="lr-hero-legend-sub">{r.sub}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>}
    </div>
  );
}

// ---------- Small ring tile ----------
export function RingTile({ value, color, label, text, sub, onClick, badge }: {
  value: number; color: string; label: string; text: ReactNode; sub?: string; onClick?: () => void; badge?: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      transition={springSoft}
      className="card lr-ringtile"
    >
      <NestedRings rings={[{ key: 'r', value, color, celebrate: false }]} size={58} stroke={8} />
      <span style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
        <span className="lr-ringtile-label">{label}</span>
        <span className="lr-ringtile-value num">{text}</span>
        {sub && <span className="lr-ringtile-sub">{sub}</span>}
      </span>
      {badge}
    </motion.button>
  );
}

// ---------- Later today ----------
const isCheckable = (i: DayItem) => i.kind === 'habit' || i.kind === 'task';

export function LaterTodayCard({ onToggleHabit, onCompleteTask, onReopenTask, onOpenDay, onTab, style, limit = 3, skipTitle }: {
  onToggleHabit: (habitId: string) => void;
  onCompleteTask: (taskId: string, title: string) => void;
  /** Untick a task that was finished today. */
  onReopenTask?: (taskId: string, title: string) => void;
  onOpenDay: () => void;
  onTab: (t: TabId) => void;
  style?: CSSProperties;
  limit?: number;
  /** Already shown in the big tile above: leave it out here. */
  skipTitle?: string | null;
}) {
  const { data } = useStore();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const items = useMemo(() => buildDay(data, now), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const doneCount = items.filter((i) => i.done && i.kind !== 'golden' && i.kind !== 'school').length;
  const total = items.filter((i) => i.kind !== 'golden' && i.kind !== 'school').length;
  const open = nextUpItems(skipTitle ? items.filter((i) => i.done || i.title !== skipTitle) : items, nowMin, data.settings.contextMode, limit);
  const reduced = useReducedMotion();
  // What you tick here, newest last, so the one you just finished is the one that stays.
  const [justDone, setJustDone] = useState<string[]>([]);
  // A ticked item fills its check and crosses out first, then fades and sinks to the bottom.
  const [settling, setSettling] = useState<Set<string>>(() => new Set());

  // Finished items don't vanish: the latest stays, faded, at the bottom; more fill any empty rows.
  const t = todayISO();
  const tickedAt = (i: DayItem): number => {
    const k = justDone.lastIndexOf(i.id);
    if (k >= 0) return 10_000 + k; // ticked here just now: newest of all
    if (i.habitId) {
      const last = data.checks.filter((c) => c.habitId === i.habitId && c.date === t).map((c) => parseHHMM(c.at) ?? 0);
      return last.length ? Math.max(...last) : 0;
    }
    return 0;
  };
  const finished = items
    .filter((i) => i.done && isCheckable(i))
    .sort((a, b) => tickedAt(b) - tickedAt(a));
  const openCheckable = items.filter((i) => isCheckable(i) && !i.done).length;
  const allDone = openCheckable === 0 && finished.length > 0;
  const fadedRoom = Math.max(1, limit - open.length);
  const faded = allDone ? [] : finished.slice(0, fadedRoom);
  const shown = allDone ? open.filter((i) => !isCheckable(i)).slice(0, 2) : [...open, ...faded];
  const evening = nowMin >= 18 * 60 || isPastSunset(data.settings.sunsetTime, now);

  const tick = (i: DayItem) => {
    if (settling.has(i.id)) return;
    if (i.done) {
      // Tap a faded one to bring it back.
      if (i.habitId) onToggleHabit(i.habitId); else if (i.taskId) onReopenTask?.(i.taskId, i.title);
      setJustDone((xs) => xs.filter((x) => x !== i.id));
      return;
    }
    hapticTap();
    const commit = () => {
      if (i.habitId) onToggleHabit(i.habitId); else if (i.taskId) onCompleteTask(i.taskId, i.title);
      setJustDone((xs) => [...xs.filter((x) => x !== i.id), i.id]);
      setSettling((s) => { const n = new Set(s); n.delete(i.id); return n; });
    };
    if (reduced) { commit(); return; }
    setSettling((s) => new Set(s).add(i.id));
    window.setTimeout(commit, 480);
  };

  const label = (i: DayItem) => {
    if (i.done) return 'Done';
    if (i.minute === null) return 'Today';
    if (i.minute < nowMin && i.kind !== 'golden') return 'Now';
    if (i.minute < nowMin) return i.kind === 'golden' ? 'Now' : 'Earlier';
    if (i.minute - nowMin <= 30) return 'Soon';
    return fmtMinute(i.minute);
  };

  return (
    <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', ...style }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6, gap: 8 }}>
        <p style={{ fontSize: 14, fontWeight: 600 }}>
          Next up <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 12, marginLeft: 4 }}>{doneCount} of {total} done</span>
        </p>
        {featureOn(data, 'plans') && (
          <button type="button" onClick={() => { hapticTap(); onOpenDay(); }} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
            {featureOn(data, 'plans.myDay') ? 'See my day →' : 'See my list →'}
          </button>
        )}
      </div>
      {allDone && (
        <AllDone
          evening={evening}
          compact={shown.length > 0}
          action={!evening && featureOn(data, 'life') ? { label: 'Find something to do outside', onClick: () => { hapticTap(); onTab('life'); } } : undefined}
        />
      )}
      {!allDone && shown.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0' }}>Nothing planned for today. Enjoy the quiet.</p>
      ) : shown.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <AnimatePresence initial={false}>
            {shown.map((i) => {
              const checkable = isCheckable(i);
              const isSettling = settling.has(i.id);
              const filled = isSettling || i.done;
              return (
                <motion.div
                  key={i.id}
                  layout={!reduced}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: i.done ? 0.5 : 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0, transition: { duration: 0.28, ease: 'easeIn' } }}
                  transition={i.done ? { ...springSoft, opacity: { duration: 0.6, ease: 'easeOut' } } : springSoft}
                  className={`lr-later-row${isSettling ? ' is-settling' : ''}${i.done ? ' is-done' : ''}`}
                  style={{ overflow: 'hidden' }}
                >
                  <span className="lr-later-time">{label(i)}</span>
                  <span className="lr-later-dot" style={{ background: colorVar(i.color) }} />
                  <button
                    type="button"
                    className="lr-later-main"
                    onClick={() => { hapticTap(); if (i.kind === 'school') requestPlansView('school'); onTab(i.kind === 'meal' ? 'meals' : i.kind === 'golden' ? 'life' : i.kind === 'task' || i.kind === 'school' ? 'plans' : 'health'); }}
                  >
                    <span className="lr-later-title">{i.title}</span>
                    {i.sub && !i.done && <span className="lr-later-sub">{i.sub}</span>}
                  </button>
                  {checkable ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.8 }}
                      animate={isSettling ? { scale: [1, 1.25, 1] } : { scale: 1 }}
                      transition={{ duration: 0.35 }}
                      aria-label={i.done ? `Mark ${i.title} not done` : `Mark ${i.title} done`}
                      onClick={() => tick(i)}
                      className="lr-later-check"
                      style={{ borderColor: colorVar(i.color), background: filled ? colorVar(i.color) : undefined, color: filled ? '#fff' : undefined }}
                    >
                      <Icon name="Check" size={12} />
                    </motion.button>
                  ) : (
                    <Icon name={i.icon as IconName} size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

// ---------- This month's spending ----------
const SPEND_COLORS = ['var(--accent)', 'var(--sand)', 'var(--good)', 'var(--warn)', 'var(--bad)', 'var(--text-muted)'];

export function MonthSpendCard({ onTab }: { onTab: (t: TabId) => void }) {
  const { data } = useStore();
  const cur = data.profile.currency;
  const byCat = new Map<string, number>();
  for (const t of txThisMonth(data)) {
    if (t.amountCents >= 0) continue;
    byCat.set(t.category, (byCat.get(t.category) ?? 0) + Math.abs(t.amountCents));
  }
  const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 4);
  const rest = sorted.slice(4).reduce((s, [, v]) => s + v, 0);
  const slices = [...top.map(([name, value]) => ({ name, value })), ...(rest > 0 ? [{ name: 'Other', value: rest }] : [])];
  const total = slices.reduce((s, x) => s + x.value, 0);

  return (
    <button type="button" className="card press" onClick={() => { hapticTap(); onTab('money'); }} style={{ padding: '18px 20px', textAlign: 'left', display: 'flex', flexDirection: 'column', height: '100%', cursor: 'pointer' }}>
      <p style={{ fontSize: 14, fontWeight: 600 }}>This month</p>
      {total === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>No spending logged yet this month.</p>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 10, flex: 1 }}>
          <div style={{ width: 112, height: 112, position: 'relative', flexShrink: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="value" innerRadius={38} outerRadius={54} paddingAngle={3} cornerRadius={4} stroke="none" isAnimationActive={false}>
                  {slices.map((s, i) => <Cell key={s.name} fill={SPEND_COLORS[i % SPEND_COLORS.length]} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <span className="num" style={{ fontSize: 15, fontWeight: 600 }}>{money(total, cur).replace(/[.,]\d{2}$/, '')}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>spent</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0, flex: 1 }}>
            {slices.map((s, i) => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ width: 8, height: 8, borderRadius: 3, background: SPEND_COLORS[i % SPEND_COLORS.length], flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>{s.name}</span>
                <span className="num" style={{ fontWeight: 600 }}>{money(s.value, cur)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </button>
  );
}

// ---------- Tonight's dinner ----------
export function TonightCard({ onTab }: { onTab: (t: TabId) => void }) {
  const { data } = useStore();
  const t = todayISO();
  const entry = data.mealPlan.find((m) => m.date === t && m.slot === 'dinner');
  const r = entry ? data.recipes.find((x) => x.id === entry.recipeId) : undefined;
  const missing = r ? r.ingredients.filter((ing) => data.shopping.some((s) => !s.checked && ing.toLowerCase().includes(s.name.toLowerCase()))).length : 0;
  // Nothing planned: something you can make with what's in the kitchen.
  const ready = !r && featureOn(data, 'meals.kitchen') ? readyNow(data, 'dinner') : null;

  return (
    <button type="button" className="card press" onClick={() => {
      hapticTap();
      if (ready) { try { sessionStorage.setItem(MEALS_VIEW_KEY, 'kitchen'); } catch { /* ignore */ } }
      onTab('meals');
    }} style={{ padding: '18px 20px', textAlign: 'left', display: 'flex', flexDirection: 'column', height: '100%', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden style={{ position: 'absolute', right: -30, bottom: -40, width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle, var(--sand-soft), transparent 70%)' }} />
      <p style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}>
        <Icon name="ChefHat" size={16} style={{ color: 'var(--sand)' }} /> Tonight
      </p>
      {r ? (
        <>
          <p style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 12, lineHeight: 1.2 }}>{r.name}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {[`${r.minutes} min`, `${r.kcal} kcal`, `${r.protein} g protein`].map((x) => (
              <span key={x} style={{ fontSize: 12, fontWeight: 500, padding: '4px 9px', borderRadius: 'var(--r-pill)', background: 'var(--surface-tint)', color: 'var(--text-secondary)' }}>{x}</span>
            ))}
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 'auto', paddingTop: 12 }}>
            {missing > 0 ? `${missing} ingredient${missing === 1 ? '' : 's'} still on your shopping list` : `${r.ingredients.length} ingredients · tap for the recipe`}
          </p>
        </>
      ) : ready ? (
        <>
          <p style={{ fontSize: 15, fontWeight: 600, marginTop: 12 }}>No dinner planned</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>You have what you need for {ready.recipe.name.toLowerCase()} ({ready.recipe.minutes} min).</p>
          <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, marginTop: 'auto', paddingTop: 12 }}>See what you can cook →</span>
        </>
      ) : (
        <>
          <p style={{ fontSize: 15, fontWeight: 600, marginTop: 12 }}>No dinner planned</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>Pick something now so future-you doesn't have to decide at 8pm.</p>
          <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, marginTop: 'auto', paddingTop: 12 }}>Plan dinner →</span>
        </>
      )}
    </button>
  );
}

// ---------- Suggestion engine ----------
// Picks what you most likely need right now. The look never changes; only
// the content does, from: time of day, where you are (Home / Work / Commute /
// Outdoors), what's in your plans, and when you usually do each habit.
type Scored = FocusSuggestion & { score: number };

export function pickFocus(opts: {
  data: ReturnType<typeof useStore>['data'];
  now: Date;
  pastSunset: boolean;
  outMin: number;
  outGoal: number;
  waterToday: number;
  waterGoal: number;
  onTab: (t: TabId) => void;
  openMyDay: () => void;
  logWalk: (min: number) => void;
  addWater: () => void;
  toggleHabit: (habitId: string) => void;
  completeTask: (taskId: string, title: string) => void;
  startFocus: (min: number) => void;
  /** Opens Life → About you. */
  openAbout?: () => void;
  /** Go out now: starts the "You're out" tile, and counts a visit when it's a saved place. */
  goOut?: (title: string, placeId?: string) => void;
  /** Fix a habit you keep skipping: give it a smaller version or a better time. */
  fixHabit?: (habitId: string, change: { tiny?: string; at?: string }) => void;
  /** You did today's experiment step. */
  experimentDone?: () => void;
  /** The experiment's days are over: close it and show what it showed. */
  experimentFinish?: () => void;
  /** Life → Looking back, where "then and now" lives. */
  openThenNow?: () => void;
  /** A short message at the bottom of the screen. */
  say?: (msg: string) => void;
  /** Opens Life → Chapter; with lookBack, its look back too. */
  openChapter?: (lookBack: boolean) => void;
  /** The "chapter cleared" moment was seen. */
  markChapterSeen?: () => void;
  /** Ticks one of the open chapter's small steps for today. */
  doChapterStep?: (step: string) => void;
  extra?: Scored[];
}): FocusSuggestion[] {
  const { data, now, pastSunset, outMin, outGoal, waterToday, waterGoal } = opts;
  const t = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const mode = data.settings.contextMode;
  const solar = solarToday(data, now);
  const day = buildDay(data, now);
  const out: Scored[] = [...(opts.extra ?? [])];
  const cur = data.profile.currency;
  // What the app knows about you nudges the scores; the look never changes.
  const learned = learn(data).insights;
  const noticed = (start: string) => learned.find((i) => i.id.startsWith(start));
  const boost = goalBoosts(data);
  const forecast = energyForecast(data, now);
  const gentle = inLowPart(data, now) || slipDay(data) === now.getDay() || forecast?.level === 'low';
  const bestNow = inBestHours(data, now);

  if (pastSunset) {
    const left = day.filter((i) => !i.done && (i.kind === 'habit' || i.kind === 'task')).length;
    out.push({
      key: 'winddown', label: 'Wind down', icon: 'MoonStars', score: 95,
      title: 'The day is done',
      body: left > 0 ? `${left} thing${left === 1 ? '' : 's'} can wait for morning. Put the screen away and rest.` : 'Everything is closed out. Sleep well — tomorrow is already planned.',
      cta: 'See tomorrow', onAction: () => opts.onTab('plans'),
    });
  }

  // Habits, scored by how close we are to when you usually do them.
  for (const i of day.filter((x) => x.kind === 'habit' && !x.done && x.habitId)) {
    const h = data.habits.find((x) => x.id === i.habitId);
    if (!h || h.kind === 'water') continue;
    const target = i.minute ?? 18 * 60;
    const diff = target - nowMin; // >0 later, <0 overdue
    let score = 58 - Math.min(40, Math.abs(diff) / 6);
    if (diff < 0 && diff > -180) score += 6; // a bit late is still the right moment
    if (h.keystone) score += 8 + (noticed(`keystone-${h.id}`) ? 10 : 0);
    if (h.kind === 'movement') score += boost.fitness;
    if (isSleepHabit(h) && nowMin < 19 * 60) score -= 30;
    if (mode === 'work' && h.kind === 'movement' && !/stretch/i.test(h.name)) score -= 15;
    if (mode === 'commute' && h.kind !== 'sleep') score -= 10;
    const when = i.learned && i.minute !== null ? `You usually do this around ${fmtMinute(i.minute)}.` : '';
    // At your low time of day, or on the day habits usually slip, offer the tiny version.
    const tiny = gentle && h.tiny ? `Just the tiny version counts today: ${h.tiny}.` : '';
    out.push({
      key: `habit-${h.id}`, label: h.keystone ? 'Keystone habit' : 'Your rhythm', icon: (h.icon as IconName) || 'Check', score,
      title: h.name,
      body: [when, tiny || (h.keystone ? 'It makes the rest of the day easier.' : 'Small and doable — tick it off and keep the streak going.')].filter(Boolean).join(' '),
      cta: 'Mark done', onAction: () => opts.toggleHabit(h.id),
    });
  }

  // Time outside.
  const daylight = solar ? nowMin >= solar.sunriseMin && nowMin < solar.sunsetMin : now.getHours() >= 8 && now.getHours() < 18;
  if (!pastSunset && outMin < outGoal && daylight) {
    const mins = Math.max(5, Math.min(15, Math.round((outGoal - outMin) / 5) * 5 || 10));
    const goldenSoon = solar && solar.goldenHourStartMin - nowMin <= 60 && nowMin < solar.sunsetMin;
    const lunch = nowMin >= 12 * 60 && nowMin < 14 * 60;
    const outsideHelps = !!noticed('outside-days');
    let score = 50 + (goldenSoon ? 10 : 0) + boost.outside + (outsideHelps ? 8 : 0);
    let title = `Take a ${mins}-minute walk`;
    let body = `${outMin === 0 ? "You haven't been outside yet today." : `${outMin} of ${outGoal} minutes outside so far.`}${goldenSoon && solar ? ` Golden hour starts at ${fmtMinute(solar.goldenHourStartMin)}.` : ''} A short loop resets the whole day.`;
    if (mode === 'outdoors') { score += 25; title = 'You’re out — make it count'; body = `Log the time you spend outside. ${outGoal - outMin} minutes to go today.`; }
    if (mode === 'commute') { score += 12; title = 'Walk part of the way'; body = 'Get off a stop early or take the long way. It counts as time outside.'; }
    if (mode === 'work') { score += lunch ? 12 : -12; if (lunch) { title = 'Lunch-break walk'; body = `Ten minutes outside between meetings. ${outGoal - outMin} minutes to go today.`; } }
    if (outsideHelps && mode !== 'outdoors') body += ' Days you get out are your better days.';
    out.push({ key: 'walk', label: 'Do this now', icon: 'Walk', score, title, body, cta: `I went · log ${mins} min`, onAction: () => opts.logWalk(mins) });
  }

  // Water pace.
  const pace = Math.max(0, Math.min(1, (nowMin - 8 * 60) / (14 * 60)));
  const behind = Math.floor(waterGoal * pace) - waterToday;
  if (!pastSunset && behind > 0) {
    out.push({
      key: 'water', label: 'Quick win', icon: 'GlassFilled', score: 38 + Math.min(behind, 3) * 5 + (mode === 'work' ? 5 : 0),
      title: 'Drink a glass of water',
      body: `You're at ${waterToday} of ${waterGoal} glasses — ${behind} behind for this time of day.`,
      cta: '+1 glass', onAction: opts.addWater,
    });
  }

  // Plans.
  for (const i of day.filter((x) => x.kind === 'task' && !x.done && x.taskId)) {
    const soon = i.minute !== null ? i.minute - nowMin : null;
    let score = soon === null ? (i.sub === 'Carried over' ? 52 : 34) : soon <= 60 && soon >= -30 ? 72 : soon < -30 ? 56 : 30;
    if (mode === 'work') score += 12;
    if (inBestTime(data, now)) score += 6; // you said this is when you have the most in you
    // Hard things in your best hours; outside them, and on a low-energy day, the small ones first.
    const task = data.tasks.find((k) => k.id === i.taskId);
    const hard = !!task && isHardTask(task);
    if (hard && bestNow) score += 10;
    if (hard && (forecast?.level === 'low' || (!bestNow && bestHours(data).length > 0))) score -= 6;
    out.push({
      key: `task-${i.taskId}`, label: soon !== null && soon >= 0 && soon <= 60 ? 'Coming up' : 'On your list', icon: 'CalendarCheck', score,
      title: i.title,
      body: i.minute !== null ? (soon !== null && soon > 0 ? `In ${soon} minutes, at ${fmtMinute(i.minute)}.` : soon !== null && soon < -5 ? `Was planned for ${fmtMinute(i.minute)}. Still worth doing?` : `Planned for ${fmtMinute(i.minute)}.`) : i.sub === 'Carried over' ? 'Carried over from earlier — close it or move it.' : 'On your list for today.',
      cta: 'Mark done', onAction: () => opts.completeTask(i.taskId!, i.title),
    });
  }

  // Work: protect one focus block.
  const focusedToday = data.focusSessions.filter((f) => f.date === t).reduce((s2, f) => s2 + f.minutes, 0);
  if (mode === 'work' && focusedToday < 25) {
    out.push({
      key: 'focus', label: 'At work', icon: 'Clock', score: 60,
      title: 'Start a 25-minute focus block',
      body: 'One thing, phone face down. A single block beats a scattered hour.',
      cta: 'Start focus', onAction: () => opts.startFocus(25),
    });
  }

  // Dinner and shopping.
  const dinner = data.mealPlan.find((m) => m.date === t && m.slot === 'dinner');
  const recipe = dinner ? data.recipes.find((r) => r.id === dinner.recipeId) : undefined;
  const openShopping = data.shopping.filter((x) => !x.checked);
  if (recipe && !pastSunset && nowMin >= 19 * 60 - recipe.minutes - 45 && nowMin < 20 * 60 && mode === 'home') {
    out.push({
      key: 'dinner', label: 'Tonight', icon: 'ChefHat', score: 66,
      title: `Start dinner: ${recipe.name}`,
      body: `${recipe.minutes} minutes, ${recipe.kcal} kcal. Starting now means eating on time.`,
      cta: 'Open recipe', onAction: () => opts.onTab('meals'),
    });
  }
  if (openShopping.length > 0 && (mode === 'outdoors' || mode === 'commute') && !pastSunset) {
    out.push({
      key: 'shopping', label: 'While you’re out', icon: 'ShoppingCart', score: mode === 'commute' && nowMin > 15 * 60 ? 70 : 58,
      title: `Grab your shopping (${openShopping.length})`,
      body: openShopping.slice(0, 3).map((x) => x.name).join(', ') + (openShopping.length > 3 ? '…' : ''),
      cta: 'Open list', onAction: () => opts.onTab('meals'),
    });
  }
  const bigSpendDay = spendDay(data) === now.getDay();
  if ((mode === 'outdoors' || mode === 'commute' || bigSpendDay) && !pastSunset) {
    const s3 = monthlySafeSummary(data);
    if (s3.source !== 'unset') {
      out.push({
        key: 'spend', label: bigSpendDay ? 'Your spending day' : 'Before you buy', icon: 'Wallet', score: 36 + boost.money + (bigSpendDay ? 8 : 0),
        title: `${money(s3.dailySafe, cur)} is safe to spend today`,
        body: `${money(Math.max(0, s3.remaining), cur)} left for the month. Log it right after so the number stays honest.`,
        cta: 'Add expense', onAction: () => opts.onTab('money'),
      });
    }
  }

  // Morning: a look at the day.
  if (now.getHours() < 11 && mode === 'home' && day.some((i) => !i.done)) {
    out.push({
      key: 'plan', label: 'Good morning', icon: 'Sun', score: 44,
      title: 'Look over your day',
      body: `${day.filter((i) => !i.done && i.kind !== 'golden').length} things planned, from habits to dinner. Two minutes now saves the scramble later.`,
      cta: 'See my day', onAction: opts.openMyDay,
    });
  }

  // ---- What it learned about you ----
  // A heads-up just before the time games and apps usually pull at you.
  const hard = hardMoment(data, now);
  const lift = liftFor(data, t);
  const trig = triggerNow(data, now);
  if (trig && !(hard && nowMin >= hard.start - 45 && nowMin < hard.start + 15) && !data.settings.appPause?.restUntil) {
    const thing = data.about?.pulls?.[0]?.toLowerCase() ?? 'games and apps';
    const instead = lift ?? (pastSunset || !daylight ? 'make a tea and leave the phone in another room for a bit' : 'a ten-minute walk');
    out.push({
      key: 'heads-up', label: 'Heads-up', icon: 'Shield', score: 76 + boost.screens,
      title: trig.id === 'afterSchool' ? 'School\'s out. This is when the pull comes.' : 'Low moods are when the pull comes',
      body: `${trig.n} of ${trig.of} pauses came ${trig.label}. Before ${thing} get a chance: ${instead.toLowerCase()}.`,
      cta: 'Give me ideas', onAction: () => opts.onTab('life'),
    });
  }
  if (hard && nowMin >= hard.start - 45 && nowMin < hard.start + 15 && !data.settings.appPause?.restUntil) {
    const thing = data.about?.pulls?.[0]?.toLowerCase() ?? 'games and apps';
    const dark = pastSunset || !daylight;
    const instead = lift ?? (dark ? 'make a tea and leave the phone in another room for a bit' : 'a ten-minute walk');
    out.push({
      key: 'heads-up', label: 'Heads-up', icon: 'Shield', score: (hard.learned ? 74 : 66) + boost.screens,
      title: `${thing[0].toUpperCase()}${thing.slice(1)} usually pull at you around now`,
      body: `${hard.learned ? `That's when most of your pauses happen.` : `You said this is the hard time.`} Get ahead of it: ${instead.toLowerCase()}.`,
      cta: 'Give me ideas', onAction: () => opts.onTab('life'),
    });
  }

  // A low mood just now: one of the things you said lifts you.
  const lastMood = [...data.moods].filter((m) => m.date === t).sort((a, b) => a.at.localeCompare(b.at)).pop();
  const moodMin = lastMood ? parseHHMM(lastMood.at) : null;
  if (lastMood && lastMood.level <= 2 && moodMin !== null && nowMin - moodMin <= 180 && nowMin >= moodMin) {
    // What actually helped the last times you felt like this.
    const helped = whatHelped(data, t);
    if (helped) {
      const go = helped.kind === 'outside' && daylight && !pastSunset && opts.goOut;
      out.push({
        key: 'helped-low', label: 'Last time', icon: 'Heart', score: 79,
        title: `Last time you felt like this, ${helped.label} helped`,
        body: `It was there on ${helped.days} of the ${helped.of} low days that turned around. Worth a try now?`,
        cta: go ? "I'll go out" : "I'll try it",
        onAction: () => { if (go && opts.goOut) opts.goOut('A walk outside'); else opts.say?.('Good. Check in again after and see.'); },
      });
    }
    if (lift) {
      out.push({
        key: 'lift', label: 'For you', icon: 'Heart', score: 78,
        title: lift,
        body: `You said this lifts you when you feel flat. Ten minutes of it, then see how you feel.`,
        cta: "I'll do it", onAction: () => opts.say?.('Good. Come back after and tell me how you feel.'),
      });
    } else if (opts.openAbout) {
      out.push({
        key: 'lift-ask', label: 'For you', icon: 'Heart', score: 60,
        title: 'What usually lifts you?',
        body: 'Tell me once and I can offer it next time you feel flat.',
        cta: 'Tell me', onAction: opts.openAbout,
      });
    }
  }

  // Sleep shows the next day: start winding down a bit before your digital sunset.
  const sunsetAt = parseHHMM(data.settings.sunsetTime);
  if (!pastSunset && sunsetAt !== null && noticed('sleep-days') && nowMin >= sunsetAt - 45 && nowMin < sunsetAt) {
    out.push({
      key: 'winddown-early', label: 'Getting late', icon: 'MoonStars', score: 58 + boost.sleep,
      title: 'Start winding down',
      body: `Your days go better after a good night. Digital sunset is at ${data.settings.sunsetTime}.`,
      cta: 'See tomorrow', onAction: () => opts.onTab('plans'),
    });
  }

  // A habit you keep skipping: offer a smaller version or a better time, one at a time.
  const slip = opts.fixHabit && !pastSunset ? slippingHabits(data, t)[0] : undefined;
  if (slip && opts.fixHabit) {
    const fix = opts.fixHabit;
    const h = slip.habit;
    out.push(slip.offer === 'smaller' ? {
      key: `slip-${h.id}`, label: 'Make it easier', icon: 'Leaf', score: 56,
      title: `${h.name} keeps slipping`,
      body: `${slip.why} A smaller version still counts on hard days: "${slip.tiny}".`,
      cta: 'Add the small version', onAction: () => fix(h.id, { tiny: slip.tiny }),
    } : {
      key: `slip-${h.id}`, label: 'Better time', icon: 'Clock', score: 56,
      title: `Move ${h.name} to ${fmtMinute(slip.time!)}?`,
      body: slip.why,
      cta: `Move it to ${fmtMinute(slip.time!)}`, onAction: () => fix(h.id, { at: fmtMinute(slip.time!) }),
    });
  }

  // Free for a while and it's light: somewhere you like.
  if (opts.goOut && !pastSunset && daylight && mode !== 'work' && mode !== 'outdoors' && !data.settings.appPause?.outingSince) {
    const free = freeStretch(data, now, solar ? solar.sunsetMin : null);
    const place = free ? likedPlace(data, t) : null;
    if (free && place) {
      const go = opts.goOut;
      out.push({
        key: 'free-out', label: 'Free time', icon: 'Trees', score: 54 + boost.outside + (outMin < outGoal ? 8 : 0) + (noticed('outside-days') ? 6 : 0),
        title: place.placeId ? `Go to ${place.title}?` : `${place.title}?`,
        body: `${free.until !== null ? `Nothing planned until ${fmtMinute(free.until)}.` : 'Nothing else planned while it\'s light.'} ${place.line}`,
        cta: "I'll go", onAction: () => go(place.title, place.placeId),
      });
      // It already says go outside, with somewhere to go; the plain walk would say it twice.
      const walk = out.findIndex((x) => x.key === 'walk');
      if (walk >= 0) out.splice(walk, 1);
    }
  }

  // The energy forecast, in the morning: how much to ask of today.
  if (forecast && now.getHours() >= 5 && now.getHours() < 11) {
    const bh = bestHours(data);
    const when = bh.length ? ` Your best hours for hard things: ${hoursLine(bh)}.` : '';
    out.push({
      key: 'forecast', label: 'Energy today', icon: forecast.level === 'low' ? 'Battery' : forecast.level === 'good' ? 'Battery4' : 'Battery3',
      score: forecast.level === 'okay' ? 36 : 48,
      title: forecast.level === 'low' ? 'Probably a lower-energy day' : forecast.level === 'good' ? 'Probably a good-energy day' : 'A normal-energy day, probably',
      body: `From ${forecast.reasons.join(', ')}. ${forecast.level === 'low' ? 'Keep it light: one thing that counts, tiny versions for the rest.' : forecast.level === 'good' ? 'A good day for the thing you keep putting off.' : 'Pace yourself.'}${when}`,
      cta: 'See my day', onAction: opts.openMyDay,
    });
  }

  // A 7-day experiment: one tap a day, and the result when it's over.
  const exp = data.about?.experiment;
  if (exp) {
    const n = experimentDay(exp, t);
    if (n > exp.days && opts.experimentFinish) {
      out.push({
        key: 'exp-done', label: 'Your experiment', icon: 'Sparkles', score: 64,
        title: `Your ${exp.days} days are up`,
        body: `"${exp.title}": you did it ${exp.done.length} of ${exp.days} days. See what it showed.`,
        cta: 'See the result', onAction: opts.experimentFinish,
      });
    } else if (n >= 1 && !exp.done.includes(t) && opts.experimentDone) {
      out.push({
        key: 'exp-today', label: `Experiment · day ${n} of ${exp.days}`, icon: 'Sparkles', score: nowMin >= 18 * 60 ? 66 : 46,
        title: exp.title,
        body: nowMin >= 18 * 60 ? 'Did you do it today? One tap keeps the experiment honest.' : 'Part of your 7-day test. Tap when you have done it today.',
        cta: 'I did it today', onAction: opts.experimentDone,
      });
    }
  }

  // Early in the month: then and now.
  const month = t.slice(0, 7);
  if (opts.openThenNow && Number(t.slice(8, 10)) <= 3 && data.about?.thenNowSeen !== month && thenAndNow(data, t).length >= 2) {
    out.push({
      key: 'then-now', label: 'New month', icon: 'TrendingUp', score: 42,
      title: 'Your month: then and now',
      body: 'Screen time, time outside, sleep and your days, next to where you started.',
      cta: 'Have a look', onAction: opts.openThenNow,
    });
  }

  // Getting to know you: one question at a time, never above anything that matters.
  const q = opts.openAbout ? nextQuestion(data, t) : null;
  if (q && opts.openAbout) {
    out.push({
      key: `ask-${q.id}`, label: 'Getting to know you', icon: 'User', score: 30,
      title: q.ask,
      body: q.why,
      cta: 'Answer', onAction: opts.openAbout,
    });
  }

  // ---- Your chapter: a three-month theme that Today leans toward ----
  const chapter = currentChapter(data, t);
  const ended = endedChapter(data, t);
  if (ended && opts.openChapter) {
    const open = opts.openChapter;
    const n = chapterNumber(data, ended);
    const won = !!ended.clearedOn || goalStates(data, ended, t).filter((g) => g.done).length >= TO_CLEAR;
    out.push({
      key: 'chapter-end', label: `Chapter ${n}`, icon: 'Compass', score: now.getHours() >= 21 ? 70 : 120,
      title: won ? `Chapter ${n} is over. Chapter ${n + 1} is waiting.` : 'Your chapter has ended',
      body: `Three months of "${ended.title}". Take two minutes to look back at what changed.`,
      cta: 'Look back', onAction: () => open(true),
    });
  }
  if (chapter) {
    const n = chapterNumber(data, chapter);
    const goals = goalStates(data, chapter, t);
    const stars = goals.filter((g) => g.done).length;
    // The moment a chapter is cleared, Today says so first, once.
    if (chapter.clearedOn && !chapter.clearSeen && opts.openChapter) {
      const open = opts.openChapter;
      const got = goals.filter((g) => g.done).map((g) => g.label.charAt(0).toLowerCase() + g.label.slice(1));
      out.push({
        key: 'chapter-cleared', label: `Chapter ${n} cleared ${starText(stars)}`, icon: 'Sparkles', score: 140,
        title: `Chapter ${n + 1} is open`,
        body: `You did it by living: ${got.join(' and ')}. Start the next chapter now, or stay for the third star.`,
        cta: 'See my story', onAction: () => { opts.markChapterSeen?.(); open(false); },
      });
    }
    // A goal that's nearly there gets a gentle push.
    const close = goals.find((g) => !g.done && g.share >= 0.8);
    if (close && !pastSunset && opts.openChapter && !(chapter.clearedOn && !chapter.clearSeen)) {
      const open = opts.openChapter;
      out.push({
        key: 'chapter-close', label: `Chapter ${n} ${starText(stars)}`, icon: close.icon, score: 48,
        title: `Nearly there: ${close.label.charAt(0).toLowerCase() + close.label.slice(1)}`,
        body: `${close.text}. One more ${stars + 1 >= TO_CLEAR && !chapter.clearedOn ? 'star clears the chapter' : 'star for this chapter'}.`,
        cta: 'See my goals', onAction: () => open(false),
      });
    }
    const step = stepForToday(chapter, t);
    if (step && opts.doChapterStep && !pastSunset) {
      const doStep = opts.doChapterStep;
      out.push({
        key: 'chapter-step', label: `Chapter ${n} ${starText(stars)}`, icon: 'Compass', score: 52 + (inBestTime(data, now) ? 4 : 0),
        title: step,
        body: chapter.why ? `Part of "${chapter.title}". ${chapter.why}` : `One of the small things "${chapter.title}" is made of.`,
        cta: 'Done it', onAction: () => doStep(step),
      });
    }
    if (chapter.lean === 'people' && data.people.length && !pastSunset) {
      const since = (p: (typeof data.people)[number]) => p.lastContact ?? p.lastMet ?? '0000';
      const who = data.people.slice().sort((a, b) => since(a).localeCompare(since(b)))[0];
      if (since(who) < lastNDays(7, t)[0]) {
        out.push({
          key: 'chapter-people', label: chapterName(chapter), icon: 'Message', score: 50,
          title: `Message ${who.name}?`,
          body: who.lastContact ? `It's been a while since you talked. Suggest something to do together.` : 'Suggest something to do together, even something small.',
          cta: 'Open People', onAction: () => opts.onTab('life'),
        });
      }
    }
    // The things that fit the chapter are pushed up; nothing else changes.
    const suffix = ` Fits your ${chapterName(chapter).toLowerCase()}.`;
    for (const s of out) {
      const b = s.key.startsWith('chapter-') ? 0 : chapterBoost(data, s.key, chapter.lean);
      if (b > 0) { s.score += b; if (!s.body.includes(suffix)) s.body = `${s.body}${suffix}`; }
    }
  } else if (!ended && !openChapter(data) && opts.openChapter && !pastSunset) {
    const open = opts.openChapter;
    const last = [...data.chapters].sort((a, b) => b.start.localeCompare(a.start))[0];
    const next = nextNumber(data);
    if (last) {
      // The next chapter is open (or this one is waiting for another go): a quiet reminder, never above anything that matters.
      const again = !isCleared(last);
      out.push({
        key: 'chapter-new', label: `Chapter ${next}`, icon: 'Compass', score: 34,
        title: again ? `Give chapter ${next} another go?` : `Chapter ${next} is open`,
        body: again ? 'Same theme with gentler goals, or something new. Three months, reached by living.' : 'Pick its theme. Three goals, reached by living, and the one after opens.',
        cta: 'Pick a theme', onAction: () => open(false),
      });
    } else if (now.getDay() === 0) {
      // On Sundays, a quiet offer to start your story.
      out.push({
        key: 'chapter-new', label: 'Chapter 1', icon: 'Compass', score: 26,
        title: 'Start your story in chapters?',
        body: 'Three months at a time, like "Winter: get outside more". Reach its goals by living and the next chapter opens.',
        cta: 'Pick a theme', onAction: () => open(false),
      });
    }
  }

  // Only suggest things from the parts of the app you use (Settings > What you use).
  const shown = out.filter((s) => suggestionOn(data, s.key));
  // What you usually skip sinks, what you usually take rises a little. Never for things that are due or in progress.
  for (const s of shown) if (s.score < 100) s.score += tileNudge(data, s.key);
  if (shown.length === 0) {
    const plans = featureOn(data, 'plans');
    shown.push({
      key: 'clear', label: 'All clear', icon: 'Sparkles', score: 0,
      title: "You're on top of today",
      body: plans ? 'Nothing urgent is waiting. Enjoy it, or set up tomorrow while it is quiet.' : 'Nothing urgent is waiting. Enjoy it.',
      cta: plans ? 'Plan tomorrow' : 'Nice',
      onAction: () => { if (plans) opts.onTab('plans'); },
    });
  }
  return shown.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** Orders "Next up" for where you are: plans first at work, errands first when out. */
export function nextUpItems(items: DayItem[], nowMin: number, mode: string, limit = 3): DayItem[] {
  const open = items.filter((i) => !i.done && (i.minute === null || i.minute >= nowMin - 90 || i.kind === 'habit' || i.kind === 'task' || i.kind === 'school'));
  const weight = (i: DayItem): number => {
    let w = i.minute === null ? 24 * 60 : Math.max(nowMin - 90, i.minute);
    // A habit you usually do hours earlier has slipped: keep it, but behind what's coming.
    if (i.kind === 'habit' && i.minute !== null && nowMin - i.minute > 180) w = 24 * 60 + i.minute;
    if (mode === 'work' && i.kind === 'task') w -= 240;
    if (mode === 'work' && i.kind === 'meal') w += 120;
    if ((mode === 'commute' || mode === 'outdoors') && (i.kind === 'golden' || i.kind === 'meal')) w -= 120;
    return w;
  };
  // Pick what matters most for where you are, then list it in time order so it reads like a schedule.
  const picked = [...open].sort((a, b) => weight(a) - weight(b)).slice(0, limit);
  const at = (i: DayItem) => (i.minute === null ? 24 * 60 : i.kind === 'habit' && nowMin - i.minute > 180 ? 24 * 60 + 1 : Math.max(nowMin - 1, i.minute));
  return picked.sort((a, b) => at(a) - at(b));
}

// Livelier colors: each ring runs from a lighter tint of its color into the full color.
// Plain Calm ignores it (the CSS only swaps the stroke when data-lively is on).
export function RingGradient({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" style={{ stopColor: `color-mix(in srgb, ${color} 62%, #ffffff)` }} />
        <stop offset="100%" style={{ stopColor: color }} />
      </linearGradient>
    </defs>
  );
}

// ---------- Slim ring row ----------
export interface SlimRing { key: string; value: number; color: string; label: string; text: ReactNode; onClick?: () => void; celebrate?: boolean }

export function SlimRingRow({ rings }: { rings: SlimRing[] }) {
  return (
    <div className="card lr-slimrings">
      {rings.map((r) => (
        <motion.button key={r.key} type="button" whileTap={{ scale: 0.94 }} transition={springControl} onClick={r.onClick} className="lr-slimring" aria-label={`${r.label}: ${typeof r.text === 'string' ? r.text : ''}`}>
          <NestedRings rings={[{ key: r.key, value: r.value, color: r.color, celebrate: r.celebrate }]} size={50} stroke={7} />
          <span className="lr-slimring-value num">{r.text}</span>
          <span className="lr-slimring-label">{r.label}</span>
        </motion.button>
      ))}
    </div>
  );
}

// ---------- Week / money / dinner swipe card (phone) ----------
export type GlanceTab = 'week' | 'money' | 'dinner';

export function pickGlanceTab(now: Date, mode: string): GlanceTab {
  const h = now.getHours();
  if (h >= 16) return 'dinner';
  if (mode === 'outdoors' || mode === 'commute') return 'money';
  return h < 12 ? 'week' : 'money';
}

// ---------- One slim line under "Next up" (phone) ----------
// The one thing worth a glance at this time of day: tonight's dinner in the
// evening, a bill that's coming up, or how often you got outside this week.
export function GlanceLine({ tab, hideMoney, onTab }: { tab: GlanceTab; hideMoney?: boolean; onTab: (t: TabId) => void }) {
  const { data } = useStore();
  const cur = data.profile.currency;
  const t = todayISO();
  let icon: IconName = 'ChefHat';
  let tone = 'var(--sand)';
  let label = '';
  let title = '';
  let sub = '';
  let dest: TabId = 'meals';
  let openKitchen = false;
  const bill = upcomingBills(data, 5)[0];
  // Money only earns the line when a bill is close; otherwise show how often you got outside.
  const want = tab === 'money' && (hideMoney || !bill) ? (hideMoney ? 'dinner' : 'week') : tab;
  // Skip anything from a part you switched off (Settings > What you use).
  const usable: Record<GlanceTab, boolean> = {
    dinner: featureOn(data, 'meals'),
    money: featureOn(data, 'money.bills') && !hideMoney && !!bill,
    week: featureOn(data, 'life.outside'),
  };
  const pick = usable[want] ? want : (['week', 'dinner', 'money'] as GlanceTab[]).find((x) => usable[x]);
  if (!pick) return null;
  if (pick === 'dinner') {
    const entry = data.mealPlan.find((m) => m.date === t && m.slot === 'dinner');
    const r = entry ? data.recipes.find((x) => x.id === entry.recipeId) : undefined;
    const ready = !r && featureOn(data, 'meals.kitchen') ? readyNow(data, 'dinner') : null;
    label = 'Tonight';
    title = r ? r.name : ready ? `You could make ${ready.recipe.name.toLowerCase()}` : 'No dinner planned yet';
    sub = r ? `${r.minutes} min · ${r.kcal} kcal` : ready ? 'With what’s in your kitchen' : 'Pick one now, so you don’t decide at 8pm';
    if (ready) openKitchen = true;
  } else if (pick === 'money') {
    icon = 'Wallet'; tone = 'var(--good)'; dest = 'money';
    if (bill) {
      label = bill.daysUntil === 0 ? 'Due today' : bill.daysUntil === 1 ? 'Due tomorrow' : `Due in ${bill.daysUntil} days`;
      title = bill.name;
      sub = money(bill.amountCents, cur);
    }
  } else {
    icon = 'Sun'; tone = 'var(--ring-outside)'; dest = 'life';
    const goal = data.settings.outdoorGoalMin || 20;
    const days = lastNDays(7).filter((d) => data.outdoor.filter((o) => o.date === d).reduce((s, o) => s + o.minutes, 0) >= goal).length;
    label = 'This week';
    title = `Outside ${days} of 7 days`;
    sub = `${goal} min a day counts`;
  }
  return (
    <button type="button" className="card press lr-glanceline" onClick={() => {
      hapticTap();
      if (openKitchen) { try { sessionStorage.setItem(MEALS_VIEW_KEY, 'kitchen'); } catch { /* ignore */ } }
      onTab(dest);
    }}>
      <span className="lr-fold-icon" style={{ color: tone, background: `color-mix(in srgb, ${tone} 13%, transparent)` }}><Icon name={icon} size={18} /></span>
      <span className="lr-fold-text">
        <span className="lr-fold-summary" style={{ fontSize: 12 }}>{label}</span>
        <span className="lr-fold-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
      </span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)', flexShrink: 0, maxWidth: '40%', textAlign: 'right' }}>{sub}</span>
    </button>
  );
}

// ---------- Where you are (one tap away on Today) ----------
const PLACES: { id: ContextMode; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'Home' },
  { id: 'work', label: 'Work', icon: 'DeviceDesktop' },
  { id: 'commute', label: 'Commute', icon: 'Walk' },
  { id: 'outdoors', label: 'Out', icon: 'Sun' },
];

export function PlaceSwitch() {
  const { data, update } = useStore();
  const toast = useToast();
  const p = placeSettings(data);
  const mode = data.settings.contextMode;
  const manual = p.enabled && !!p.manualUntil && Date.now() < p.manualUntil;
  // Just the chips. Picking one sets it for a while; tapping the picked one again hands it back to automatic.
  const pick = (id: ContextMode, on: boolean) => {
    hapticTap();
    if (!on) { setPlaceManually(update, id); return; }
    if (manual) { resumeAutoPlace(update); toast('Back to switching by itself'); }
  };
  return (
    <div className="lr-place">
      <div className="lr-place-pills" role="radiogroup" aria-label="Where are you?">
        {PLACES.map((x) => {
          const on = x.id === mode;
          return (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={on}
              title={on && manual ? 'Set by you. Tap again to switch by itself.' : undefined}
              onClick={() => pick(x.id, on)}
              className={on ? 'on' : undefined}
            >
              {on && <motion.span layoutId="lr-place-pill" className="lr-place-bg" transition={springSoft} />}
              <span className="lr-place-in"><Icon name={x.icon} size={13} /> {x.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
