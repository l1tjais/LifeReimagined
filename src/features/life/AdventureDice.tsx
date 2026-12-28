// Life → Adventure dice: roll three dice for a random outing. Tap one die to
// roll just that one again. "Let's go" starts the walk timer, like "I'm bored".
import { motion, useReducedMotionConfig } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { Button, Icon } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';
import { springSnappy } from '../../ui/motion';
import { markVisitedById } from '../../lib/places';
import { hapticSuccess, hapticTap, hapticTick } from '../../lib/native';
import { DICE, diceContext, diceFaces, rollAll, rollFace, rollTitle } from './diceLogic';
import type { DieId, Face, Roll } from './diceLogic';
import './dice.css';

const SHUFFLE_MS = 70;
const ROLL_STEPS = [7, 10, 13]; // each die lands a little after the one before

/** `withCard={false}` hides the card: the dice then open from "I'm bored" through `openSignal`. */
export function AdventureDice({ onGo, withCard = true, openSignal = 0 }: { onGo: (title: string) => void; withCard?: boolean; openSignal?: number }) {
  const { data, update } = useStore();
  const reduced = useReducedMotionConfig();
  const [open, setOpen] = useState(false);
  const [faces, setFaces] = useState<Record<DieId, Face[]> | null>(null);
  const [roll, setRoll] = useState<Roll | null>(null);
  const [rolling, setRolling] = useState<Record<DieId, boolean>>({ where: false, what: false, how: false });
  const [spin, setSpin] = useState<Record<DieId, number>>({ where: 0, what: 0, how: 0 });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  /** Tumble these dice through a few faces, then land on `final`. */
  const tumble = (all: Record<DieId, Face[]>, final: Roll, ids: DieId[]) => {
    clearTimers();
    if (reduced) { setRoll(final); hapticSuccess(); return; }
    setRolling((r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, true])) }));
    setSpin((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, s[id] + 1])) }));
    ids.forEach((id, n) => {
      const steps = ids.length === 1 ? 8 : ROLL_STEPS[n] ?? 10;
      for (let i = 1; i <= steps; i++) {
        timers.current.push(setTimeout(() => {
          const last = i === steps;
          setRoll((r) => {
            const base = r ?? final;
            return { ...base, [id]: last ? final[id] : rollFace(all[id], base[id]) };
          });
          if (last) {
            setRolling((r) => ({ ...r, [id]: false }));
            if (n === ids.length - 1) hapticSuccess(); else hapticTick();
          } else if (i % 2 === 0) {
            hapticTick();
          }
        }, i * SHUFFLE_MS * (1 + i / steps / 1.5)));
      }
    });
  };

  const openIt = () => {
    hapticTap();
    const all = diceFaces(data, diceContext(data));
    setFaces(all);
    const first = rollAll(all);
    setRoll(first);
    setOpen(true);
    // Let the sheet slide up before the dice tumble.
    timers.current.push(setTimeout(() => tumble(all, first, ['where', 'what', 'how']), 260));
  };

  // Asked to open from outside (the "I'm bored" sheet): wait for that sheet to slide away first.
  useEffect(() => {
    if (!openSignal) return;
    const t = setTimeout(openIt, 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  const rollAgain = () => {
    if (!faces || !roll) return;
    hapticTap();
    tumble(faces, rollAll(faces, roll), ['where', 'what', 'how']);
  };

  const rollOne = (id: DieId) => {
    if (!faces || !roll || rolling[id]) return;
    hapticTap();
    tumble(faces, { ...roll, [id]: rollFace(faces[id], roll[id]) }, [id]);
  };

  const anyRolling = rolling.where || rolling.what || rolling.how;

  const go = () => {
    if (!roll) return;
    hapticSuccess();
    setOpen(false);
    clearTimers();
    if (roll.where.placeId) update((d) => { markVisitedById(d, roll.where.placeId); });
    onGo(rollTitle(roll, data));
  };

  return (
    <>
      {withCard && <motion.button
        type="button"
        onClick={openIt}
        whileTap={{ scale: 0.97 }}
        className="card press"
        style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', textAlign: 'left', width: '100%' }}
      >
        <span className="lr-dice-icon"><Icon name="Dice" size={22} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Adventure dice</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>Roll for a random outing</span>
        </span>
        <Icon name="ChevronRight" size={18} style={{ color: 'var(--text-muted)' }} />
      </motion.button>}

      <Sheet open={open} onClose={() => { clearTimers(); setOpen(false); }} title="Adventure dice">
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
          Where, what and how. Don’t like one? Tap that die to roll it again.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {roll && DICE.map((d) => {
            const f = roll[d.id];
            return (
              <button key={d.id} type="button" className="press lr-die" data-rolling={rolling[d.id] ? '1' : undefined}
                onClick={() => rollOne(d.id)} aria-label={`${d.label}: ${f.text}. Tap to roll again.`} aria-live="polite">
                <motion.span className="lr-die-cube" animate={reduced ? undefined : { rotate: spin[d.id] * 360 }}
                  transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}>
                  <Icon name={f.icon} size={20} />
                </motion.span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="eyebrow" style={{ display: 'block', color: 'var(--text-muted)' }}>{d.label}</span>
                  <motion.span key={f.key} initial={reduced ? false : { opacity: 0.3, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.12 }}
                    style={{ display: 'block', fontSize: 14, fontWeight: 500, lineHeight: 1.35, marginTop: 2 }}>
                    {f.text}
                  </motion.span>
                </span>
                <Icon name="Refresh" size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
        <motion.div layout transition={springSnappy} style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <Button onClick={go} disabled={anyRolling} style={{ flex: 1, justifyContent: 'center' }}><Icon name="Walk" size={15} /> Let’s go</Button>
          <Button variant="ghost" onClick={rollAgain} disabled={anyRolling}><Icon name="Dice" size={15} /> Roll all</Button>
        </motion.div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.45 }}>
          “Let’s go” starts the walk timer. The dice only use places you saved and ideas that work anywhere.
        </p>
      </Sheet>
    </>
  );
}
