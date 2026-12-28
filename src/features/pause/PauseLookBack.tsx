// A gentle look back at the week's pauses: what usually sent you away, what
// helped, and one small idea. Words instead of scores, and no streaks.
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { Card, Icon } from '../../ui/bits';
import { addDays, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess } from '../../lib/native';
import { useToast } from '../../ui/Toast';
import { lookBack } from './logic';

export function PauseLookBackCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const lb = useMemo(() => lookBack(data), [data]);
  const [added, setAdded] = useState(false);
  if (!lb) return null;

  const addIdea = () => {
    if (!lb.idea) return;
    hapticSuccess();
    update((d) => { d.tasks.push({ id: uid(), title: lb.idea!.taskTitle, date: addDays(todayISO(), 1), time: lb.idea!.time, done: false, area: 'health' }); });
    setAdded(true);
    toast(`Added to tomorrow at ${lb.idea.time}`);
  };

  return (
    <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <p className="eyebrow">The pause · last 7 days</p>
        <p style={{ fontSize: 20, fontWeight: 600, marginTop: 4, letterSpacing: '-0.01em' }}>Your week, gently</p>
      </div>
      {lb.reasons.length > 0 && (
        <div>
          <p style={{ fontSize: 14, fontWeight: 600 }}>What usually sent you away</p>
          {lb.reasons.map((r) => (
            <div key={r.label} style={{ marginTop: 9 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span>{r.label}</span><span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{r.word}</span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--surface-tint)', marginTop: 5, overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(8, r.share * 100)}%`, height: '100%', borderRadius: 4, background: r.color }} />
              </div>
            </div>
          ))}
          {lb.window && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>{lb.window}</p>}
        </div>
      )}
      {lb.helped.length > 0 && (
        <div>
          <p style={{ fontSize: 14, fontWeight: 600 }}>What helped</p>
          {lb.helped.map((h) => (
            <div key={h.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid var(--line)', fontSize: 14 }}>
              <Icon name={h.icon} size={16} style={{ color: 'var(--good)' }} />
              <span style={{ flex: 1 }}>{h.label}</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{h.when}</span>
            </div>
          ))}
        </div>
      )}
      {lb.idea && (
        <div className="lr-hero" style={{ padding: 16, borderRadius: 'var(--r-lg)', display: 'block', minHeight: 0 }}>
          <p className="lr-hero-label">One idea for this week</p>
          <p style={{ fontSize: 15, fontWeight: 600, marginTop: 6, lineHeight: 1.35, color: '#fff' }}>{lb.idea.text}</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {added ? <span className="lr-hero-ghost">Added for tomorrow</span> : <button type="button" className="lr-hero-cta" onClick={addIdea}>Add to My day</button>}
          </div>
        </div>
      )}
    </Card>
  );
}
