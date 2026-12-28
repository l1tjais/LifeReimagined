import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { tasksToday } from '../../lib/selectors';
import { Icon } from '../../ui/bits';
import { springControl, springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import { hapticSuccess, hapticTap } from '../../lib/native';
import type { AppData, BigThing } from '../../types';
import { launchDue } from '../rhythm/rhythmLogic';

/** Today's big thing, if you picked one today. */
export function bigThingToday(data: AppData): BigThing | null {
  const b = data.settings.bigThing;
  return b && b.date === todayISO() && b.text.trim() ? b : null;
}

// ---------- One big thing ----------
// In the morning it asks one question. Once you answer, it's a single line
// you can tick off. Nothing else.
export function BigThingCard({ onDone, skipTitle }: { onDone?: () => void; skipTitle?: string | null }) {
  const { data, update } = useStore();
  const toast = useToast();
  const reduced = !!useReducedMotion();
  const thing = bigThingToday(data);
  const [text, setText] = useState('');
  const [changing, setChanging] = useState(false);
  const hour = new Date().getHours();

  const pick = (value: string) => {
    const v = value.trim();
    if (!v) return;
    hapticSuccess();
    update((d) => { d.settings.bigThing = { date: todayISO(), text: v.slice(0, 120) }; });
    setText('');
    setChanging(false);
  };

  const toggleDone = () => {
    if (!thing) return;
    if (thing.doneAt) {
      hapticTap();
      update((d) => { if (d.settings.bigThing) d.settings.bigThing.doneAt = undefined; });
      return;
    }
    hapticSuccess();
    update((d) => { if (d.settings.bigThing) d.settings.bigThing.doneAt = new Date().toISOString(); });
    toast('That was the big one. Well done.', () => {
      update((d) => { if (d.settings.bigThing) d.settings.bigThing.doneAt = undefined; });
    });
    onDone?.();
  };

  // While the morning launch is waiting, it asks this same question: don't ask twice.
  if (!thing && !changing && launchDue(data)) return null;

  if (!thing || changing) {
    const ideas = tasksToday(data).map((t) => t.title).filter((x) => x !== thing?.text && x !== skipTitle).slice(0, 3);
    return (
      <div className="card lr-big">
        <p className="lr-big-label"><Icon name="Flame" size={14} /> One big thing</p>
        <p className="lr-big-ask">
          {hour < 12 ? 'What would make today count?' : hour < 18 ? 'Still time for one thing that counts.' : 'One thing for the rest of today?'}
        </p>
        <form
          className="lr-big-form"
          onSubmit={(e) => { e.preventDefault(); pick(text); }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Go for a long walk"
            aria-label="Your one big thing today"
            maxLength={120}
            enterKeyHint="done"
          />
          <motion.button type="submit" whileTap={{ scale: 0.95 }} transition={springControl} disabled={!text.trim()} className="lr-big-set">
            Set
          </motion.button>
        </form>
        {ideas.length > 0 && (
          <div className="lr-big-ideas">
            {ideas.map((x) => (
              <button key={x} type="button" className="press" onClick={() => pick(x)}>{x}</button>
            ))}
          </div>
        )}
        {changing && (
          <button type="button" className="lr-big-link" onClick={() => setChanging(false)}>Keep “{thing?.text}”</button>
        )}
      </div>
    );
  }

  const done = !!thing.doneAt;
  return (
    <div className={`card lr-big lr-big-set-state${done ? ' is-done' : ''}`}>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        transition={springControl}
        onClick={toggleDone}
        className="lr-big-check"
        aria-pressed={done}
        aria-label={done ? `Mark “${thing.text}” not done` : `Mark “${thing.text}” done`}
      >
        <AnimatePresence initial={false}>
          {done && (
            <motion.span
              key="tick"
              initial={reduced ? false : { scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0 }}
              transition={springSoft}
              style={{ display: 'flex' }}
            >
              <Icon name="Check" size={18} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p className="lr-big-label">{done ? 'Done today' : 'Your big thing today'}</p>
        <p className="lr-big-text">{thing.text}</p>
      </div>
      {!done && (
        <button type="button" className="lr-big-link" onClick={() => { hapticTap(); setText(''); setChanging(true); }}>Change</button>
      )}
    </div>
  );
}
