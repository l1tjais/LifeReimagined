import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { nowHHMM } from '../../lib/dayplan';
import { featureOn } from '../../lib/features';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Icon } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';
import { springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import { openFold } from '../../ui/Fold';
import type { AppData, RoughThing } from '../../types';
import { firstThree, roughToday, swapThing, whenAgo, winsToShow } from './roughLogic';
import './rough.css';

const OPEN_EVENT = 'lr:rough-open';

/** Opens the "Rough day" sheet from anywhere (the header button, the big tile, Health). */
export function openRoughDay() {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

/** Turns today's rough day off: everything comes back, and habits stop showing their tiny versions. */
export function endRoughDay(d: AppData) {
  d.settings.roughDay = undefined;
  if (d.settings.tinyDay === todayISO()) d.settings.tinyDay = undefined;
}

// ---------- The sheet: pick the three things ----------
export function RoughDaySheet() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [things, setThings] = useState<RoughThing[]>([]);

  useEffect(() => {
    const h = () => { setThings(firstThree(data)); setOpen(true); };
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  }, [data]);

  const swap = (i: number) => {
    hapticTap();
    setThings((xs) => xs.map((x, j) => (j === i ? swapThing(data, i, x) : x)));
  };

  const start = () => {
    hapticSuccess();
    update((d) => {
      d.settings.roughDay = { date: todayISO(), things };
      d.settings.tinyDay = todayISO();
    });
    setOpen(false);
    toast('Just these three today. The rest can wait.');
  };

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Rough day">
      <div className="lr-rough-sheet">
        <p className="lr-rough-lead">Let’s make today small. Just three things, and nothing else counts against you.</p>
        <div className="lr-rough-picks">
          {things.map((x, i) => (
            <div key={i} className="lr-rough-pick">
              <span className="lr-rough-num">{i + 1}</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={x.title} className="lr-rough-pick-title" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
                  {x.title}
                </motion.span>
              </AnimatePresence>
              <button type="button" className="press lr-rough-swap" onClick={() => swap(i)} aria-label={`Something else instead of “${x.title}”`} title="Something else">
                <Icon name="Refresh" size={16} />
              </button>
            </div>
          ))}
        </div>
        <p className="lr-rough-note">Habits show their tiny versions today. Tap the arrows to swap one for something else.</p>
        <Button onClick={start} style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}>Make today small</Button>
      </div>
    </Sheet>
  );
}

// ---------- The card on Today ----------
export function RoughDayCard({ onAllDone, showingAll }: { onAllDone?: () => void; showingAll: boolean }) {
  const { data, update } = useStore();
  const toast = useToast();
  const reduced = !!useReducedMotion();
  const rough = roughToday(data);
  if (!rough) return null;
  const t = rough.date;
  const doneN = rough.things.filter((x) => x.done).length;
  const allDone = doneN === rough.things.length;

  const tick = (id: string) => {
    const x = rough.things.find((k) => k.id === id);
    if (!x) return;
    const turningOn = !x.done;
    if (turningOn && doneN + 1 === rough.things.length) { hapticSuccess(); onAllDone?.(); } else hapticTap();
    update((d) => {
      const r = d.settings.roughDay;
      const k = r?.things.find((y) => y.id === id);
      if (!r || !k) return;
      k.done = turningOn;
      if (turningOn) {
        if (k.kind === 'water') { const e = { id: uid(), date: t, glasses: 1 }; d.water.push(e); k.logId = e.id; }
        if (k.kind === 'outside') { const e = { id: uid(), date: t, minutes: 5, kind: 'walk' as const }; d.outdoor.push(e); k.logId = e.id; }
        if (k.kind === 'habit' && k.ref && !d.checks.some((c) => c.habitId === k.ref && c.date === t)) {
          const e = { id: uid(), habitId: k.ref, date: t, at: nowHHMM(), tiny: true }; d.checks.push(e); k.logId = e.id;
        }
        if (k.kind === 'person' && k.ref) { const p = d.people.find((q) => q.id === k.ref); if (p) { k.prev = p.lastContact; p.lastContact = t; } }
      } else {
        if (k.logId) {
          d.water = d.water.filter((e) => e.id !== k.logId);
          d.outdoor = d.outdoor.filter((e) => e.id !== k.logId);
          d.checks = d.checks.filter((e) => e.id !== k.logId);
          k.logId = undefined;
        }
        if (k.kind === 'person' && k.ref) { const p = d.people.find((q) => q.id === k.ref); if (p && p.lastContact === t) p.lastContact = k.prev; k.prev = undefined; }
      }
    });
    if (turningOn && doneN + 1 === rough.things.length) toast('All three. On a day like this, that’s a whole day.');
  };

  const backToNormal = () => {
    hapticTap();
    const before = data.settings.roughDay;
    const tiny = data.settings.tinyDay;
    update((d) => endRoughDay(d));
    toast('Back to a normal day', () => update((d) => { d.settings.roughDay = before; d.settings.tinyDay = tiny; }));
  };

  const toggleAll = () => {
    hapticTap();
    update((d) => { if (d.settings.roughDay) d.settings.roughDay.showAll = !showingAll; });
  };

  return (
    <div className={`card lr-rough${allDone ? ' is-done' : ''}`}>
      <p className="lr-rough-label"><Icon name="Umbrella" size={14} /> Rough day · just these three</p>
      <div className="lr-rough-list">
        {rough.things.map((x) => (
          <motion.button
            key={x.id}
            type="button"
            className="press lr-rough-item"
            aria-pressed={!!x.done}
            onClick={() => tick(x.id)}
            whileTap={reduced ? undefined : { scale: 0.98 }}
          >
            <span className="lr-rough-tick">
              <AnimatePresence initial={false}>
                {x.done && (
                  <motion.span key="t" initial={reduced ? false : { scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={springSoft} style={{ display: 'flex' }}>
                    <Icon name="Check" size={14} />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <span className="lr-rough-item-title">{x.title}</span>
          </motion.button>
        ))}
      </div>
      <p className="lr-rough-meta">
        {allDone ? 'All done. Anything more today is extra.' : doneN === 0 ? 'One at a time. Any order is fine.' : `${doneN} of ${rough.things.length} done. That counts.`}
      </p>
      <div className="lr-rough-links">
        <button type="button" onClick={toggleAll}>{showingAll ? 'Hide the rest of Today' : 'Show the rest of Today'}</button>
        <button type="button" onClick={backToNormal}>Back to a normal day</button>
      </div>
    </div>
  );
}

// ---------- Wins, shown on a rough day ----------
export function WinsReminderCard({ onOpenWins }: { onOpenWins: () => void }) {
  const { data } = useStore();
  if (!featureOn(data, 'life.wins')) return null;
  const wins = winsToShow(data, 3);
  return (
    <div className="card lr-wins-remind">
      <p className="lr-rough-label lr-wins-label"><Icon name="Trophy" size={14} /> You did these</p>
      {wins.length ? (
        <>
          <ul className="lr-wins-remind-list">
            {wins.map((w) => (
              <li key={w.id}>
                <span>{w.text}</span>
                <small>{whenAgo(w.date)}</small>
              </li>
            ))}
          </ul>
          <p className="lr-rough-meta">Hard days pass. The person who did these is still you.</p>
        </>
      ) : (
        <p className="lr-rough-meta" style={{ marginTop: 6 }}>
          When you feel up to it, write down one thing you’re proud of. It will be here on the next rough day.
        </p>
      )}
      <button type="button" className="lr-wins-open" onClick={() => { hapticTap(); onOpenWins(); }}>
        {wins.length ? 'All your wins' : 'Add a win'}
      </button>
    </div>
  );
}

/** Opens Life → Looking back at the big wins. */
export function openWins(goLife: () => void) {
  openFold('life-g-back');
  goLife();
  window.setTimeout(() => document.getElementById('big-wins')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500);
}
