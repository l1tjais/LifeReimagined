import { setPlaceManually } from '../../lib/place';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { contextCards } from '../../lib/seed';
import { energyQuest } from '../../lib/selectors';
import { Card, Chip, Icon, Ring, colorVar } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { StaggerItem, springControl, springSoft, springBouncy } from '../../ui/motion';
import { ENERGY_LEVELS, EnergySheet } from './EnergyLog';
import { weekdayShort, todayISO } from '../../lib/date';
import { ScrubLine, scrubDay, scrubDim, useScrub } from '../../ui/Scrub';
import { hapticTick, useIsCompact } from '../../lib/native';
import type { ContextMode } from '../../types';

const MODE_PILLS: { id: ContextMode; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'Home' },
  { id: 'work', label: 'Work', icon: 'DeviceDesktop' },
  { id: 'commute', label: 'Commute', icon: 'Walk' },
  { id: 'outdoors', label: 'Outdoors', icon: 'Sun' },
];

// ==================== Living Context ====================
// "Where are you right now?" A smooth 4-pill switcher lets you shift modes
// in one tap so Today reshapes around the moment instead of shouting about
// every area of life at once.

export function ContextCard() {
  const { data, update } = useStore();
  const compact = useIsCompact();
  const mode = data.settings.contextMode;
  const card = contextCards.find((c) => c.id === mode) ?? contextCards[0];
  const name = data.profile.name || 'friend';

  const setMode = (next: ContextMode) => {
    if (next === mode) return;
    hapticTick();
    setPlaceManually(update, next);
  };

  const h = new Date().getHours();
  const title = mode === 'home'
    ? (h < 12 ? 'Slow start to the day.' : h < 18 ? 'Easy afternoon reset.' : 'Ease into the evening.')
    : card.title.replace('{name}', name);
  const body = card.body.replace('{name}', name);

  return (
    <StaggerItem style={{ gridColumn: '1 / -1' }}>
      <div className="card" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div
            role="tablist"
            aria-label="Current context"
            style={compact
              ? {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  width: '100%',
                  alignItems: 'center',
                  background: 'var(--surface-tint)',
                  borderRadius: 'var(--r-pill)',
                  padding: 3,
                  gap: 2,
                }
              : {
                  display: 'inline-flex',
                  alignItems: 'center',
                  background: 'var(--surface-tint)',
                  borderRadius: 'var(--r-pill)',
                  padding: 3,
                  gap: 2,
                  flexWrap: 'wrap',
                }}
          >
            {MODE_PILLS.map((m) => {
              const active = m.id === mode;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(m.id)}
                  className="press"
                  style={{
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: compact ? 'center' : undefined,
                    gap: compact ? 4 : 5,
                    padding: compact ? '7px 4px' : '6px 11px',
                    borderRadius: 'var(--r-pill)',
                    fontSize: compact ? 12 : 12,
                    fontWeight: 500,
                    color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="ctx-mode-pill"
                      transition={springControl}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: 'var(--r-pill)',
                        background: 'var(--accent)',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                      }}
                    />
                  )}
                  <span style={{ position: 'relative', display: 'flex' }}>
                    <Icon name={m.icon} size={13} />
                  </span>
                  <span style={{ position: 'relative' }}>{m.label}</span>
                </button>
              );
            })}
          </div>
          <PauseWins />
        </div>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>{title}</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.48 }}>{body}</p>
        </div>
      </div>
    </StaggerItem>
  );
}

// Small inline count of today's pause wins (times you chose "Back to my life") — the context card shows the
// user their own quiet victories ("2 pauses over the feed today").
function PauseWins() {
  const { data } = useStore();
  const n = data.pauses.filter((p) => p.date === todayISO()).length;
  if (n === 0) return null;
  return (
    <Chip tone="good">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <Icon name="Shield" size={12} /> {n} pause{n === 1 ? '' : 's'} won today
      </span>
    </Chip>
  );
}

// ==================== Daily Energy Quest ====================
// The energy graph, turned into a game you win by checking in. Log today's
// energy; hit the goal and today's column "ignites". A streak counter rewards
// showing up, not feeling great — a low-energy log still counts as playing.

export function EnergyQuestCard() {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const q = energyQuest(data);
  const trailScrub = useScrub({ count: q.series.length });
  const trailDay = trailScrub.active !== null ? q.series[trailScrub.active] : null;
  const todayMeta = q.today !== null
    ? ENERGY_LEVELS.find((l) => l.level === Math.round(q.today!)) ?? ENERGY_LEVELS[2]
    : null;

  return (
    <>
      <StaggerItem>
        <Card style={{ padding: 20, height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
          {/* Quest glow when today's goal is met */}
          {q.met && (
            <motion.div
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              style={{
                position: 'absolute', top: -60, right: -50, width: 180, height: 180, borderRadius: '50%',
                background: 'radial-gradient(circle, var(--good-soft), transparent 70%)',
              }}
            />
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="Battery4" size={17} style={{ color: 'var(--accent)' }} />
              <p style={{ fontSize: 14, fontWeight: 500 }}>Daily energy quest</p>
            </div>
            {q.streak >= 2 && (
              <motion.span
                key={q.streak}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={springBouncy}
              >
                <Chip tone="warn">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Icon name="Flame" size={12} /> {q.streak}-day streak
                  </span>
                </Chip>
              </motion.span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 12, position: 'relative' }}>
            <Ring value={q.met ? 1 : 0} size={58} stroke={7} color={q.met ? 'var(--good)' : 'var(--surface-tint-strong)'}>
              <Icon name={q.met ? 'Check' : 'Battery'} size={20} style={{ color: q.met ? 'var(--good)' : 'var(--text-muted)' }} />
            </Ring>
            <div style={{ flex: 1, minWidth: 0 }}>
              {q.today === null ? (
                <>
                  <p style={{ fontSize: 14, fontWeight: 500 }}>One check-in clears today</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.45 }}>
                    Not how you should feel — how you actually feel. That's the whole quest.
                  </p>
                </>
              ) : q.met ? (
                <>
                  <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--good)' }}>Quest cleared — {todayMeta?.label.toLowerCase()}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    You aimed for {q.goal}, you're at {q.today}. Come back tomorrow.
                  </p>
                </>
              ) : (
                <>
                  <p style={{ fontSize: 14, fontWeight: 500 }}>Logged: {todayMeta?.label.toLowerCase()} ({q.today})</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Below your {q.goal} goal — logging it still counts. Honesty is the streak.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* 7-day mini trail — the "graph" of the quest */}
          <div {...trailScrub.bind} style={{ ...trailScrub.bind.style, display: 'flex', gap: 5, marginTop: 14, alignItems: 'flex-end' }} aria-label="Your energy this week. Slide along to read each day.">
            {q.series.map((p, i) => {
              const isToday = i === q.series.length - 1;
              const meta = p.level !== null ? ENERGY_LEVELS.find((l) => l.level === Math.round(p.level!)) : null;
              const h = p.level !== null ? Math.max(14, (p.level / 5) * 40) : 6;
              return (
                <div key={p.date} style={{ flex: 1, textAlign: 'center', ...scrubDim(trailScrub.active, i) }} title={`${weekdayShort(p.date)}: ${p.level ?? 'not logged'}`}>
                  <div style={{ height: 42, display: 'flex', alignItems: 'flex-end' }}>
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: h }}
                      transition={{ ...springSoft, delay: 0.04 * i }}
                      style={{
                        width: '100%', borderRadius: 6,
                        background: meta?.color ?? 'var(--surface-tint-strong)',
                        opacity: p.level !== null ? (p.level >= q.goal ? 1 : 0.55) : 1,
                      }}
                    />
                  </div>
                  <p style={{ fontSize: 9, color: isToday ? 'var(--accent)' : 'var(--text-muted)', marginTop: 3, fontWeight: isToday ? 500 : 400 }}>
                    {weekdayShort(p.date)[0]}
                  </p>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <ScrubLine
              style={{ fontSize: 12, flex: 1, minWidth: 0 }}
              text={trailDay ? `${scrubDay(trailDay.date)}: ${trailDay.level !== null ? `energy ${Math.round(trailDay.level * 10) / 10}${trailDay.level >= q.goal ? ', goal met' : ''}` : 'not logged'}` : null}
              idle={`${q.logged}/7 days · goal ≥ ${q.goal}`}
            />
            <button
              onClick={() => setOpen(true)}
              className="press"
              style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}
            >
              {q.today === null ? 'Check in' : 'Log again'}
            </button>
          </div>
        </Card>
      </StaggerItem>

      <EnergySheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

// Re-export so Dashboard can tone-check the quest colour without importing
// the whole levels list twice.
export const questColor = colorVar;
