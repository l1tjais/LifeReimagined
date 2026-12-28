// Your week, part one: close last week in five quiet questions. Part two is
// "Plan the next week" (WeekPlan.tsx). Both live on Plans > Week (the review used to sit on Life).
import { motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, prettyDate, reviewWeekOf } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Icon } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { Field, TextArea, TextInput } from '../../ui/Sheet';
import { LifeReport } from '../life/LifeReport';

export function SundayReview() {
  const { data, update } = useStore();
  const toast = useToast();

  // Monday–Sunday window for the review week (including Monday-morning grace window).
  const weekOf = reviewWeekOf();
  const existing = data.reviews.find((r) => r.weekOf === weekOf);

  const [wins, setWins] = useState(existing?.wins ?? '');
  const [slips, setSlips] = useState(existing?.slips ?? '');
  const [energy, setEnergy] = useState<number>(existing?.energy ?? 3);
  const [focusNext, setFocusNext] = useState(existing?.focusNext ?? '');
  const [saved, setSaved] = useState(!!existing);

  const weekStats = (() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekOf, i));
    const outMin = data.outdoor.filter((o) => days.includes(o.date)).reduce((s, o) => s + o.minutes, 0);
    const focusMin = data.focusSessions.filter((f) => days.includes(f.date)).reduce((s, f) => s + f.minutes, 0);
    const habitsDone = data.checks.filter((c) => days.includes(c.date)).length;
    const avgRating = (() => {
      const rs = data.ratings.filter((r) => days.includes(r.date));
      return rs.length ? (rs.reduce((s, r) => s + r.rating, 0) / rs.length).toFixed(1) : '—';
    })();
    return { outMin, focusMin, habitsDone, avgRating };
  })();

  const save = () => {
    update((d) => {
      d.reviews = d.reviews.filter((r) => r.weekOf !== weekOf);
      d.reviews.push({ id: uid(), weekOf, wins, slips, energy: energy as 1 | 2 | 3 | 4 | 5, outdoorMinutes: weekStats.outMin, focusNext });
    });
    setSaved(true);
    toast('Week reflected. Onward.');
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Your week in numbers</p>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, marginBottom: 16 }}>Week of {prettyDate(weekOf)}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
          {[
            { label: 'Outside', value: `${weekStats.outMin} min`, icon: 'Walk' as const },
            { label: 'Focus', value: `${weekStats.focusMin} min`, icon: 'Clock' as const },
            { label: 'Habits done', value: String(weekStats.habitsDone), icon: 'Check' as const },
            { label: 'Avg day rating', value: String(weekStats.avgRating), icon: 'Flame' as const },
          ].map((s) => (
            <div key={s.label} style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14 }}>
              <Icon name={s.icon} size={16} style={{ color: 'var(--accent)' }} />
              <p className="num" style={{ fontSize: 20, fontWeight: 500, marginTop: 8 }}>{s.value}</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.label}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 4 }}>The five quiet questions</p>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16 }}>Five minutes, once a week. This is where change compounds.</p>
        <Field label="What went well?"><TextArea value={wins} onChange={(e) => { setWins(e.target.value); setSaved(false); }} placeholder="Even small ones count." /></Field>
        <Field label="What slipped, and why?"><TextArea value={slips} onChange={(e) => { setSlips(e.target.value); setSaved(false); }} placeholder="No judgment — just notice." /></Field>
        <Field label="Energy this week">
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <motion.button key={n} whileTap={{ scale: 0.88 }} onClick={() => { setEnergy(n); setSaved(false); }}
                style={{
                  flex: 1, height: 40, borderRadius: 'var(--r-sm)',
                  background: energy >= n ? 'var(--accent)' : 'var(--surface-tint)',
                  color: energy >= n ? 'var(--accent-contrast)' : 'var(--text-muted)', fontSize: 13, fontWeight: 500,
                }}>{n}</motion.button>
            ))}
          </div>
        </Field>
        <Field label="One focus for next week"><TextInput value={focusNext} onChange={(e) => { setFocusNext(e.target.value); setSaved(false); }} placeholder="One thing, not ten." /></Field>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {saved ? 'Saved — update anyway' : 'Save this week'}
        </Button>
      </Card>

      {data.reviews.length > 1 && (
        <Card style={{ padding: 20 }}>
          <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 14 }}>Past reflections</p>
          {[...data.reviews].sort((a, b) => b.weekOf.localeCompare(a.weekOf)).slice(0, 6).map((r) => (
            <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>Week of {prettyDate(r.weekOf)}</p>
              {r.focusNext && <p style={{ fontSize: 13, marginTop: 4 }}>🎯 {r.focusNext}</p>}
              {r.wins && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{r.wins}</p>}
            </div>
          ))}
        </Card>
      )}

      <LifeReport />
    </motion.div>
  );
}
