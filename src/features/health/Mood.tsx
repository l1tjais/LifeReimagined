import { motion } from 'framer-motion';
import { IconMoodCry, IconMoodEmpty, IconMoodHappy, IconMoodSad, IconMoodSmile } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { nowHHMM } from '../../lib/dayplan';
import { uid } from '../../lib/format';
import { hapticTick } from '../../lib/native';
import { Card, Icon } from '../../ui/bits';
import { springBouncy, springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import { TextInput } from '../../ui/Sheet';
import { ENERGY_LEVELS } from '../energy/EnergyLog';
import { MOOD_LEVELS, MOOD_MIN_DAYS, moodLifts, moodMeta } from './moodLogic';

const FACES = [IconMoodCry, IconMoodSad, IconMoodEmpty, IconMoodSmile, IconMoodHappy];

// One check-in for how you are: mood in one tap (several a day is fine), energy
// in one tap (feeds the energy trail), and from the evening, how the day was
// (feeds the day grid in Life). Under it: what your own days say lifts your mood.
export function MoodCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const taps = (data.moods ?? []).filter((m) => m.date === t);
  const last = taps.length ? taps[taps.length - 1] : null;
  const { scored, lifts } = useMemo(() => moodLifts(data), [data]);

  const tap = (level: 1 | 2 | 3 | 4 | 5) => {
    hapticTick();
    const entry = { id: uid(), date: t, at: nowHHMM(), level };
    update((d) => {
      if (!d.moods) d.moods = [];
      d.moods.push(entry);
      if (d.moods.length > 3000) d.moods.splice(0, d.moods.length - 3000);
    });
    toast(`Feeling ${moodMeta(level).label.toLowerCase()}. Noted.`, () => {
      update((d) => { d.moods = d.moods.filter((m) => m.id !== entry.id); });
    });
  };

  const energyTaps = data.energy.filter((e) => e.date === t);
  const lastEnergy = energyTaps.length ? energyTaps[energyTaps.length - 1] : null;
  const tapEnergy = (level: 1 | 2 | 3 | 4 | 5) => {
    hapticTick();
    const entry = { id: uid(), date: t, level };
    update((d) => { d.energy.push(entry); });
    const label = ENERGY_LEVELS.find((l) => l.level === level)?.label ?? '';
    toast(`Energy: ${label.toLowerCase()}. Noted.`, () => {
      update((d) => { d.energy = d.energy.filter((e) => e.id !== entry.id); });
    });
  };

  const rated = data.ratings.find((r) => r.date === t);
  const evening = nowHHMM() >= '17:00';
  const [note, setNote] = useState(rated?.note ?? '');
  const rateDay = (rating: 1 | 2 | 3 | 4 | 5) => {
    hapticTick();
    update((d) => {
      const old = d.ratings.find((r) => r.date === t);
      d.ratings = d.ratings.filter((r) => r.date !== t);
      d.ratings.push({ date: t, rating, note: old?.note });
    });
  };
  const saveNote = () => {
    const clean = note.trim();
    if (!rated || clean === (rated.note ?? '')) return;
    update((d) => { const r = d.ratings.find((x) => x.date === t); if (r) r.note = clean || undefined; });
  };

  const maxLift = lifts.length ? Math.max(...lifts.map((l) => l.lift)) : 1;

  return (
    <Card style={{ padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <p style={{ fontSize: 14, fontWeight: 500 }}>Check in · how do you feel?</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {last ? `${moodMeta(last.level).label} at ${last.at}${taps.length > 1 ? ` · ${taps.length} today` : ''}` : 'One tap'}
        </p>
      </div>

      <div role="group" aria-label="Your mood right now" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6, marginTop: 10 }}>
        {MOOD_LEVELS.map((m, i) => {
          const Face = FACES[i];
          const active = last?.level === m.level;
          return (
            <motion.button
              key={m.level}
              type="button"
              onClick={() => tap(m.level)}
              whileTap={{ scale: 0.86 }}
              transition={springBouncy}
              aria-label={m.label}
              aria-pressed={active}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '8px 0 6px', borderRadius: 'var(--r-sm)',
                background: active ? m.soft : 'var(--surface-tint)',
                color: active ? m.color : 'var(--text-secondary)',
                border: `1.5px solid ${active ? m.color : 'transparent'}`,
              }}
            >
              <motion.span
                key={active ? `on-${last?.id}` : 'off'}
                initial={active ? { scale: 0.6 } : false}
                animate={{ scale: 1 }}
                transition={springBouncy}
                style={{ display: 'flex' }}
              >
                <Face size={24} stroke={1.7} />
              </motion.span>
              <span style={{ fontSize: 11, fontWeight: active ? 600 : 500 }}>{m.label}</span>
            </motion.button>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginTop: 14 }}>
        <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>Energy</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {lastEnergy ? `${ENERGY_LEVELS.find((l) => l.level === lastEnergy.level)?.label}${energyTaps.length > 1 ? ` · ${energyTaps.length} today` : ''}` : 'One tap'}
        </p>
      </div>
      <div role="group" aria-label="Your energy right now" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6, marginTop: 6 }}>
        {ENERGY_LEVELS.map((l) => {
          const active = lastEnergy?.level === l.level;
          return (
            <motion.button
              key={l.level}
              type="button"
              onClick={() => tapEnergy(l.level)}
              whileTap={{ scale: 0.9 }}
              transition={springBouncy}
              aria-label={`Energy: ${l.label}`}
              aria-pressed={active}
              style={{
                padding: '7px 0', borderRadius: 'var(--r-sm)', fontSize: 11, fontWeight: active ? 600 : 500,
                background: active ? l.soft : 'var(--surface-tint)',
                color: active ? l.color : 'var(--text-secondary)',
                border: `1.5px solid ${active ? l.color : 'transparent'}`,
              }}
            >
              {l.label}
            </motion.button>
          );
        })}
      </div>

      {(evening || rated) && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginTop: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>How was today?</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rated ? `${rated.rating} of 5` : 'One honest tap'}</p>
          </div>
          <div role="group" aria-label="Rate today" style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            {([1, 2, 3, 4, 5] as const).map((n) => {
              const on = !!rated && rated.rating >= n;
              return (
                <motion.button
                  key={n}
                  type="button"
                  onClick={() => rateDay(n)}
                  whileTap={{ scale: 0.85 }}
                  transition={springBouncy}
                  aria-label={`${n} of 5`}
                  aria-pressed={rated?.rating === n}
                  style={{
                    width: 36, height: 36, borderRadius: '50%', fontSize: 15,
                    background: on ? 'var(--sand)' : 'var(--surface-tint)',
                    color: on ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  ★
                </motion.button>
              );
            })}
          </div>
          {rated && (
            <TextInput
              placeholder="A line about the day (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={saveNote}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              style={{ marginTop: 10, width: '100%' }}
            />
          )}
        </>
      )}

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name="Sparkles" size={13} /> What lifts your mood
        </p>
        {lifts.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 9 }}>
            {lifts.map((l, i) => (
              <div key={l.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                  <span>{l.label}</span>
                  <span className="num" style={{ color: 'var(--good)', fontWeight: 600 }}>+{l.lift.toFixed(1)}</span>
                </div>
                <div style={{ height: 5, borderRadius: 3, background: 'var(--surface-tint)', marginTop: 4, overflow: 'hidden' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(12, (l.lift / maxLift) * 100)}%` }}
                    transition={{ ...springSoft, delay: 0.05 * i }}
                    style={{ height: '100%', borderRadius: 3, background: 'var(--good)' }}
                  />
                </div>
              </div>
            ))}
            <p style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              How much better your mood is on days with each one, from your last {scored} days.
            </p>
          </div>
        ) : (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
            {scored < MOOD_MIN_DAYS
              ? `Tap a face on ${MOOD_MIN_DAYS - scored} more day${MOOD_MIN_DAYS - scored === 1 ? '' : 's'} and this shows what lifts it, from your own days. Rating how today was counts too.`
              : 'Nothing stands out yet. Keep tapping. As soon as something clearly goes with your better days, it shows here.'}
          </p>
        )}
      </div>
    </Card>
  );
}
