// Things that didn't happen get a new day, without guilt. In the evening it
// offers to move today's open things to tomorrow; things from earlier days get
// a calm "today, tomorrow or someday" instead of an "overdue" warning.
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, isoOf } from '../../lib/date';
import { Icon } from '../../ui/bits';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { fromBefore, leftToday, moveTask } from './planLogic';
import type { AppData, Task } from '../../types';

export function MoveOnCard({ now = new Date() }: { now?: Date }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const today = isoOf(now);
  const tomorrow = addDays(today, 1);
  const earlier = fromBefore(data, today);
  const tonight = leftToday(data, now);
  const items = [...earlier, ...tonight];
  if (items.length === 0) return null;

  const evening = tonight.length > 0;
  const n = items.length;
  const title = evening
    ? `${n === 1 ? 'One thing' : `${n} things`} didn't fit today`
    : `${n === 1 ? 'One thing' : `${n} things`} from before`;
  const body = evening ? "That's normal. Days are shorter than lists. Give them a new day?" : 'Still worth doing? Pick a day that fits.';

  const snapshot = (ids: string[]) => data.tasks.filter((t) => ids.includes(t.id)).map((t) => ({ id: t.id, date: t.date, moved: t.moved }));
  const restore = (snap: ReturnType<typeof snapshot>) => (d: AppData) => {
    for (const s of snap) { const t = d.tasks.find((x) => x.id === s.id); if (t) { t.date = s.date; t.moved = s.moved; } }
  };

  const moveAll = (to: string | undefined, label: string) => {
    const ids = items.map((t) => t.id);
    const snap = snapshot(ids);
    hapticSuccess();
    update((d) => { for (const id of ids) moveTask(d, id, to); });
    toast(label, () => update(restore(snap)));
  };

  const moveOne = (t: Task, to: string | undefined, label: string) => {
    const snap = snapshot([t.id]);
    hapticTap();
    update((d) => moveTask(d, t.id, to));
    toast(label, () => update(restore(snap)));
  };

  const letGo = (t: Task) => {
    hapticTap();
    update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id); });
    toast(`Let go of ${t.title}`, () => update((d) => { d.tasks.push(t); }));
  };

  return (
    <motion.div layout className="card lr-moveon" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span className="lr-moveon-icon"><Icon name={evening ? 'Moon' : 'CalendarCheck'} size={17} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 15, fontWeight: 650 }}>{title}</p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>{body}</p>
        </div>
      </div>
      <div className="lr-moveon-actions">
        <button type="button" className="lr-pill is-main press" onClick={() => moveAll(tomorrow, n === 1 ? 'Moved to tomorrow' : `${n} things moved to tomorrow`)}>
          Move to tomorrow
        </button>
        {!evening && (
          <button type="button" className="lr-pill press" onClick={() => moveAll(today, n === 1 ? 'On today' : `${n} things on today`)}>Do today</button>
        )}
        <button type="button" className="lr-pill press" onClick={() => { hapticTap(); setPicking((p) => !p); }}>
          {picking ? 'Done' : 'Pick one by one'}
        </button>
      </div>
      <AnimatePresence initial={false}>
        {picking && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            {items.map((t) => (
              <div key={t.id} className="lr-moveon-row">
                <span className="lr-moveon-title">{t.title}</span>
                {t.date !== today && <button type="button" className="lr-pill sm press" onClick={() => moveOne(t, today, 'On today')}>Today</button>}
                <button type="button" className="lr-pill sm press" onClick={() => moveOne(t, tomorrow, 'Moved to tomorrow')}>Tomorrow</button>
                <button type="button" className="lr-pill sm press" onClick={() => moveOne(t, undefined, 'Moved to someday')}>Someday</button>
                <button type="button" className="lr-pill sm press" aria-label={`Let go of ${t.title}`} onClick={() => letGo(t)}><Icon name="X" size={13} /></button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
