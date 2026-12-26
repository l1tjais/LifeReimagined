// "One focus" Today layout: a big "Do this now" tile with nested activity
// rings, a Later-today list, ring tiles, this month's spending and tonight's
// dinner. Data comes from the store; nothing here keeps its own records.
import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { useStore } from '../../lib/store';
import { money } from '../../lib/format';
import { todayISO } from '../../lib/date';
import { buildDay, fmtMinute, solarToday } from '../../lib/dayplan';
import type { DayItem } from '../../lib/dayplan';
import { checkedOn, txThisMonth } from '../../lib/selectors';
import { Icon, colorVar } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { springControl, springSoft } from '../../ui/motion';
import { hapticTap } from '../../lib/native';
import type { TabId } from '../../app/Shell';

// ---------- Rings ----------
export interface RingSpec { value: number; color: string; key: string }

export function NestedRings({ rings, size, stroke, gap = 4, track }: {
  rings: RingSpec[]; size: number; stroke: number; gap?: number; track?: string;
}) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', transform: 'rotate(-90deg)', flexShrink: 0 }} aria-hidden>
      {rings.map((r, i) => {
        const radius = size / 2 - stroke / 2 - i * (stroke + gap);
        if (radius <= stroke / 2) return null;
        const c = 2 * Math.PI * radius;
        const v = Math.max(0, Math.min(1, r.value));
        return (
          <g key={r.key}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} style={{ stroke: track ?? r.color, opacity: track ? 1 : 0.18 }} />
            <motion.circle
              cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round"
              style={{ stroke: r.color }}
              strokeDasharray={c}
              initial={{ strokeDashoffset: c }}
              animate={{ strokeDashoffset: c * (1 - v) }}
              transition={{ type: 'spring', stiffness: 60, damping: 18, delay: 0.1 + i * 0.08 }}
            />
          </g>
        );
      })}
    </svg>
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

export function FocusHero({ suggestions, rings, onOpenDay }: {
  suggestions: FocusSuggestion[];
  rings: HeroRing[];
  onOpenDay: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const s = suggestions[idx % Math.max(1, suggestions.length)];
  const many = suggestions.length > 1;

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
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={springControl}
            className="lr-hero-ghost"
            onClick={() => { hapticTap(); if (many) setIdx((i) => (i + 1) % suggestions.length); else onOpenDay(); }}
          >
            {many ? 'Something else' : 'See my day'}
          </motion.button>
        </div>
      </div>

      <div className="lr-hero-rings">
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
      </div>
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
      <NestedRings rings={[{ key: 'r', value, color }]} size={58} stroke={8} />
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
export function LaterTodayCard({ onToggleHabit, onCompleteTask, onOpenDay, onTab, style }: {
  onToggleHabit: (habitId: string) => void;
  onCompleteTask: (taskId: string, title: string) => void;
  onOpenDay: () => void;
  onTab: (t: TabId) => void;
  style?: CSSProperties;
}) {
  const { data } = useStore();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const items = useMemo(() => buildDay(data, now), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = items.filter((i) => !i.done && (i.minute === null || i.minute >= nowMin - 90 || i.kind === 'habit' || i.kind === 'task'));
  const doneCount = items.filter((i) => i.done && i.kind !== 'golden').length;
  const total = items.filter((i) => i.kind !== 'golden').length;
  const shown = open.slice(0, 6);

  const label = (i: DayItem) => {
    if (i.minute === null) return 'Today';
    if (i.minute < nowMin) return i.kind === 'golden' ? 'Now' : 'Earlier';
    if (i.minute - nowMin <= 30) return 'Soon';
    return fmtMinute(i.minute);
  };

  return (
    <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', ...style }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6, gap: 8 }}>
        <p style={{ fontSize: 14, fontWeight: 600 }}>
          Later today <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 12.5, marginLeft: 4 }}>{doneCount} of {total} done</span>
        </p>
        <button type="button" onClick={() => { hapticTap(); onOpenDay(); }} style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600 }}>
          See my day →
        </button>
      </div>
      {shown.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0' }}>Everything for today is done. Enjoy the quiet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <AnimatePresence initial={false}>
            {shown.map((i) => {
              const checkable = i.kind === 'habit' || i.kind === 'task';
              return (
                <motion.div
                  key={i.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
                  className="lr-later-row"
                >
                  <span className="lr-later-time">{label(i)}</span>
                  <span className="lr-later-dot" style={{ background: colorVar(i.color) }} />
                  <button
                    type="button"
                    className="lr-later-main"
                    onClick={() => { hapticTap(); onTab(i.kind === 'meal' ? 'meals' : i.kind === 'golden' ? 'life' : i.kind === 'task' ? 'plans' : 'health'); }}
                  >
                    <span className="lr-later-title">{i.title}</span>
                    {i.sub && <span className="lr-later-sub">{i.sub}</span>}
                  </button>
                  {checkable ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.8 }}
                      aria-label={`Mark ${i.title} done`}
                      onClick={() => (i.habitId ? onToggleHabit(i.habitId) : i.taskId && onCompleteTask(i.taskId, i.title))}
                      className="lr-later-check"
                      style={{ borderColor: colorVar(i.color) }}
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
          {open.length > shown.length && (
            <button type="button" onClick={onOpenDay} style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '10px 0 0', textAlign: 'left' }}>
              +{open.length - shown.length} more in My day
            </button>
          )}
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
              <span className="num" style={{ fontSize: 15, fontWeight: 650 }}>{money(total, cur).replace(/[.,]\d{2}$/, '')}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>spent</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0, flex: 1 }}>
            {slices.map((s, i) => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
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

  return (
    <button type="button" className="card press" onClick={() => { hapticTap(); onTab('meals'); }} style={{ padding: '18px 20px', textAlign: 'left', display: 'flex', flexDirection: 'column', height: '100%', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden style={{ position: 'absolute', right: -30, bottom: -40, width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle, var(--sand-soft), transparent 70%)' }} />
      <p style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}>
        <Icon name="ChefHat" size={16} style={{ color: 'var(--sand)' }} /> Tonight
      </p>
      {r ? (
        <>
          <p style={{ fontSize: 19, fontWeight: 650, letterSpacing: '-0.02em', marginTop: 12, lineHeight: 1.2 }}>{r.name}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {[`${r.minutes} min`, `${r.kcal} kcal`, `${r.protein} g protein`].map((x) => (
              <span key={x} style={{ fontSize: 11.5, fontWeight: 500, padding: '4px 9px', borderRadius: 99, background: 'var(--surface-tint)', color: 'var(--text-secondary)' }}>{x}</span>
            ))}
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 'auto', paddingTop: 12 }}>
            {missing > 0 ? `${missing} ingredient${missing === 1 ? '' : 's'} still on your shopping list` : `${r.ingredients.length} ingredients · tap for the recipe`}
          </p>
        </>
      ) : (
        <>
          <p style={{ fontSize: 16, fontWeight: 600, marginTop: 12 }}>No dinner planned</p>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>Pick something now so future-you doesn't have to decide at 8pm.</p>
          <span style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, marginTop: 'auto', paddingTop: 12 }}>Plan dinner →</span>
        </>
      )}
    </button>
  );
}

// ---------- Suggestion engine ----------
export function pickFocus(opts: {
  data: ReturnType<typeof useStore>['data'];
  now: Date;
  pastSunset: boolean;
  outMin: number;
  outGoal: number;
  waterToday: number;
  waterGoal: number;
  onTab: (t: TabId) => void;
  logWalk: (min: number) => void;
  addWater: () => void;
  toggleHabit: (habitId: string) => void;
  completeTask: (taskId: string, title: string) => void;
}): FocusSuggestion[] {
  const { data, now, pastSunset, outMin, outGoal, waterToday, waterGoal } = opts;
  const t = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const out: FocusSuggestion[] = [];
  const solar = solarToday(data, now);
  const day = buildDay(data, now);

  if (pastSunset) {
    const left = day.filter((i) => !i.done && (i.kind === 'habit' || i.kind === 'task')).length;
    out.push({
      key: 'winddown', label: 'Wind down', icon: 'MoonStars',
      title: 'The day is done',
      body: left > 0 ? `${left} thing${left === 1 ? '' : 's'} can wait for morning. Put the screen away and rest.` : 'Everything is closed out. Sleep well — tomorrow is already planned.',
      cta: 'See tomorrow', onAction: () => opts.onTab('plans'),
    });
  }

  const daylight = solar ? nowMin >= solar.sunriseMin && nowMin < solar.sunsetMin : now.getHours() >= 8 && now.getHours() < 18;
  if (!pastSunset && outMin < outGoal && daylight) {
    const mins = Math.max(5, Math.min(15, Math.round((outGoal - outMin) / 5) * 5 || 10));
    const golden = solar && nowMin < solar.goldenHourStartMin
      ? `Golden hour starts at ${fmtMinute(solar.goldenHourStartMin)}.`
      : solar && nowMin < solar.sunsetMin ? `It's golden hour right now — sunset at ${fmtMinute(solar.sunsetMin)}.` : '';
    out.push({
      key: 'walk', label: 'Do this now', icon: 'Walk',
      title: `Take a ${mins}-minute walk`,
      body: `${outMin === 0 ? "You haven't been outside yet today." : `${outMin} of ${outGoal} minutes outside so far.`} ${golden} A short loop resets the whole day.`.replace(/\s+/g, ' ').trim(),
      cta: `I went · log ${mins} min`, onAction: () => opts.logWalk(mins),
    });
  }

  const habits = data.habits.filter((h) => !h.archived && h.kind !== 'water' && !checkedOn(data, h.id, t));
  habits.sort((a, b) => Number(!!b.keystone) - Number(!!a.keystone));
  for (const h of habits.slice(0, 2)) {
    out.push({
      key: `habit-${h.id}`, label: h.keystone ? 'Keystone habit' : 'Next habit', icon: (h.icon as IconName) || 'Check',
      title: h.name,
      body: h.keystone ? 'This is the one that makes the rest easier. Do it first and the day follows.' : 'Small and doable. Tick it off and keep the streak going.',
      cta: 'Mark done', onAction: () => opts.toggleHabit(h.id),
    });
  }

  const wakeMin = 8 * 60;
  const sleepMin = 22 * 60;
  const pace = Math.max(0, Math.min(1, (nowMin - wakeMin) / (sleepMin - wakeMin)));
  if (!pastSunset && waterToday < Math.floor(waterGoal * pace)) {
    out.push({
      key: 'water', label: 'Quick win', icon: 'GlassFilled',
      title: 'Drink a glass of water',
      body: `You're at ${waterToday} of ${waterGoal} glasses — a little behind pace for this time of day.`,
      cta: '+1 glass', onAction: opts.addWater,
    });
  }

  const task = day.find((i) => i.kind === 'task' && !i.done);
  if (task?.taskId) {
    out.push({
      key: `task-${task.taskId}`, label: 'On your list', icon: 'CalendarCheck',
      title: task.title,
      body: task.minute !== null ? `Planned for ${fmtMinute(task.minute)} today.` : 'On your list for today.',
      cta: 'Mark done', onAction: () => opts.completeTask(task.taskId!, task.title),
    });
  }

  if (out.length === 0) {
    out.push({
      key: 'clear', label: 'All clear', icon: 'Sparkles',
      title: "You're on top of today",
      body: 'Nothing urgent is waiting. Enjoy it, or set up tomorrow while it is quiet.',
      cta: 'Plan tomorrow', onAction: () => opts.onTab('plans'),
    });
  }
  return out;
}
