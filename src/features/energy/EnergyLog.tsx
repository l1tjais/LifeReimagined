import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { useAddEffect } from '../../lib/useAddEffect';
import { energySeries, energyToday } from '../../lib/selectors';
import { lastNDays, weekdayShort, todayISO } from '../../lib/date';
import { localHHmm, todayLocalISO } from '../../lib/time';
import { uid } from '../../lib/format';
import { Button, Card, Chip, Icon } from '../../ui/bits';
import { StaggerItem, springSnappy, springBouncy } from '../../ui/motion';
import { Field, Sheet, TextArea } from '../../ui/Sheet';
import { ScrubLine, scrubDay, scrubDim, useScrub } from '../../ui/Scrub';

// Energy is a 1–5 self-report, so the scale needs words, not just numbers:
// a bare "3" means nothing without an anchor. Each level gets a label and a
// colour, and the colour is reused by the 7-day chart so the two read as one.
export const ENERGY_LEVELS = [
  { level: 1, label: 'Drained', hint: 'Running on empty', color: 'var(--bad)', soft: 'var(--bad-soft)' },
  { level: 2, label: 'Low', hint: 'Going through the motions', color: 'var(--bad)', soft: 'var(--bad-soft)' },
  { level: 3, label: 'Okay', hint: 'Steady, nothing spare', color: 'var(--warn)', soft: 'var(--warn-soft)' },
  { level: 4, label: 'Good', hint: 'Clear and capable', color: 'var(--good)', soft: 'var(--good-soft)' },
  { level: 5, label: 'Energized', hint: 'Could take on the world', color: 'var(--good)', soft: 'var(--good-soft)' },
] as const;

const levelMeta = (level: number) =>
  ENERGY_LEVELS.find((l) => l.level === Math.round(level)) ?? ENERGY_LEVELS[2];

// ==================== Log sheet ====================
export function EnergySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [level, setLevel] = useState<number | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) { setLevel(null); setNote(''); }
  }, [open]);

  const saved = energyToday(data);
  const countToday = data.energy.filter((e) => e.date === todayISO()).length;

  const save = () => {
    if (!level) return;
    const entry = {
      id: uid(),
      date: todayLocalISO(),
      level: level as 1 | 2 | 3 | 4 | 5,
      note: note.trim() || undefined,
    };
    update((d) => { d.energy.push(entry); });
    setLevel(null);
    setNote('');
    onClose();
    toast(`Energy logged — ${levelMeta(level).label.toLowerCase()}`, () => {
      update((d) => { d.energy = d.energy.filter((e) => e.id !== entry.id); });
    });
  };

  return (
    <Sheet open={open} onClose={onClose} title="How's your energy?">
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: -6, marginBottom: 16, lineHeight: 1.5 }}>
        Not how you <em>should</em> feel — how you actually feel. Log it again later if it shifts.
        {countToday > 0 && ` ${countToday} check-in${countToday === 1 ? '' : 's'} today${saved !== null ? `, averaging ${saved}` : ''}.`}
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {[...ENERGY_LEVELS].reverse().map((l) => {
          const active = level === l.level;
          return (
            <motion.button
              key={l.level}
              onClick={() => setLevel(l.level)}
              whileTap={{ scale: 0.97 }}
              transition={springSnappy}
              aria-pressed={active}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
                padding: '11px 14px', borderRadius: 'var(--r-sm)',
                background: active ? l.soft : 'var(--surface-tint)',
                border: `1.5px solid ${active ? l.color : 'transparent'}`,
              }}
            >
              <span style={{
                width: 30, height: 30, borderRadius: 'var(--r-sm)', flexShrink: 0,
                background: active ? l.color : 'var(--surface-tint-strong)',
                color: active ? '#fff' : 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 500,
              }} className="num">{l.level}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 500, color: active ? l.color : 'var(--text)' }}>{l.label}</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{l.hint}</p>
              </span>
              {active && (
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springBouncy} style={{ display: 'flex' }}>
                  <Icon name="Check" size={17} style={{ color: l.color }} />
                </motion.span>
              )}
            </motion.button>
          );
        })}
      </div>

      <Field label="What's behind it? (optional)">
        <TextArea
          placeholder="e.g. slept badly, good run, heavy meeting…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>

      <Button
        onClick={save}
        style={{ width: '100%', justifyContent: 'center', marginTop: 6, opacity: level ? 1 : 0.5 }}
      >
        Save energy entry
      </Button>
      <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 10 }}>
        {localHHmm()}
      </p>
    </Sheet>
  );
}

// ==================== Dashboard card ====================
export function EnergyCard() {
  const { data } = useStore();
  const [open, setOpen] = useState(false);

  useAddEffect((t) => { if (t === 'energy') setOpen(true); });

  const series = energySeries(data, 7);
  const logged = series.filter((p) => p.level !== null);
  const avg = logged.length
    ? logged.reduce((s, p) => s + (p.level ?? 0), 0) / logged.length
    : null;
  const today = energyToday(data);
  const todayMeta = today !== null ? levelMeta(today) : null;

  // Compare this week's average with the 7 days before it, so the number has
  // a direction. Silent when either window is too sparse to be meaningful.
  const prior = energySeries(data, 14).slice(0, 7).filter((p) => p.level !== null);
  const priorAvg = prior.length >= 3
    ? prior.reduce((s, p) => s + (p.level ?? 0), 0) / prior.length
    : null;
  const delta = avg !== null && priorAvg !== null ? avg - priorAvg : null;
  const scrub = useScrub({ count: series.length });
  const picked = scrub.active !== null ? series[scrub.active] : null;

  return (
    <>
      <Card style={{ padding: 20, height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="Battery" size={16} style={{ color: 'var(--accent)' }} />
              <p style={{ fontSize: 14, fontWeight: 500 }}>Energy</p>
            </div>
            <p className="num" style={{ fontSize: 26, fontWeight: 500, marginTop: 6, letterSpacing: '-0.02em' }}>
              {today !== null ? today : '—'}
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400, marginLeft: 6 }}>
                {todayMeta ? todayMeta.label.toLowerCase() : 'not logged today'}
              </span>
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
            {avg !== null && (
              <Chip tone={avg >= 3.5 ? 'good' : avg >= 2.5 ? 'warn' : 'bad'}>
                avg {avg.toFixed(1)}
              </Chip>
            )}
            {delta !== null && Math.abs(delta) >= 0.15 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 12, color: delta > 0 ? 'var(--good)' : 'var(--bad)' }}>
                <Icon name={delta > 0 ? 'TrendingUp' : 'TrendingDown'} size={13} />
                {delta > 0 ? '+' : ''}{delta.toFixed(1)} vs last week
              </span>
            )}
          </div>
        </div>

        {/* 7-day columns */}
        <div {...scrub.bind} style={{ ...scrub.bind.style, display: 'flex', gap: 6, alignItems: 'flex-end', marginTop: 18, flex: 1, minHeight: 76 }} aria-label="Energy this week. Slide along to read each day.">
          {series.map((p, i) => {
            const isToday = p.date === todayISO();
            const meta = p.level !== null ? levelMeta(p.level) : null;
            const h = p.level !== null ? (p.level / 5) * 100 : 0;
            return (
              <div key={p.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, ...scrubDim(scrub.active, i) }}>
                <div
                  title={p.level !== null
                    ? `${weekdayShort(p.date)}: ${p.level} — ${meta?.label}`
                    : `${weekdayShort(p.date)}: not logged`}
                  style={{
                    width: '100%', height: 72, borderRadius: 8,
                    background: 'var(--surface-tint)',
                    border: isToday ? '1.5px solid var(--accent)' : '1.5px solid transparent',
                    display: 'flex', alignItems: 'flex-end', overflow: 'hidden', position: 'relative',
                  }}
                >
                  {p.level !== null ? (
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.max(h, 12)}%` }}
                      transition={{ ...springSnappy, delay: 0.05 * i }}
                      style={{ width: '100%', background: meta?.color, borderRadius: 6 }}
                    />
                  ) : (
                    <div style={{
                      width: '100%', height: '100%',
                      backgroundImage: 'repeating-linear-gradient(135deg, var(--line) 0 4px, transparent 4px 8px)',
                    }} />
                  )}
                </div>
                <span className="num" style={{
                  fontSize: 10, fontWeight: isToday ? 500 : 400,
                  color: p.level !== null ? 'var(--text-secondary)' : 'var(--text-muted)',
                }}>
                  {p.level !== null ? p.level : '·'}
                </span>
                <span style={{ fontSize: 10, color: isToday ? 'var(--accent)' : 'var(--text-muted)', fontWeight: isToday ? 500 : 400 }}>
                  {weekdayShort(p.date)[0]}
                </span>
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, gap: 10 }}>
          <ScrubLine
            style={{ fontSize: 12, flex: 1, minWidth: 0 }}
            text={picked ? `${scrubDay(picked.date)}: ${picked.level !== null ? `${picked.level}, ${levelMeta(picked.level).label.toLowerCase()}` : 'not logged'}` : null}
            idle={logged.length === 0
              ? 'Log once a day to see the shape of your weeks.'
              : `${logged.length} of 7 days logged`}
          />
          <Button variant="ghost" onClick={() => setOpen(true)}>
            <Icon name="Plus" size={14} /> Log energy
          </Button>
        </div>
      </Card>

      <EnergySheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

// Small helper so the dashboard grid can size this like its other cards.
export function EnergyCardItem() {
  return (
    <StaggerItem>
      <EnergyCard />
    </StaggerItem>
  );
}

// Keep `lastNDays` import meaningful for consumers who build their own mini
// chart — exported for the Health page and future "immersive" views.
export const energyWindow = (days = 7) => lastNDays(days);
