import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { playSound } from '../lib/sound';
import { Icon } from './bits';
import { springSnappy, springBouncy } from './motion';

export type AddTarget = 'expense' | 'task' | 'weigh' | 'food' | 'meal' | 'habit' | 'energy';

const ITEMS: { id: AddTarget; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'task', label: 'Task', icon: 'CalendarCheck' },
  { id: 'expense', label: 'Expense', icon: 'Wallet' },
  { id: 'food', label: 'Food you ate', icon: 'Apple' },
  { id: 'meal', label: 'Meal plan', icon: 'ChefHat' },
  { id: 'weigh', label: 'Weigh-in', icon: 'Scale' },
  { id: 'energy', label: 'Energy check-in', icon: 'Battery' },
  { id: 'habit', label: 'Habit', icon: 'Heart' },
];

export function AddMenu({ open, onPick, onClose, centered = false, shown = () => true }: { open: boolean; onPick: (t: AddTarget) => void; onClose: () => void; centered?: boolean; shown?: (t: AddTarget) => boolean }) {
  const items = ITEMS.filter((it) => shown(it.id));
  // On the phone the + sits in the middle of the tab bar, so the menu grows up out of it.
  const reduced = useReducedMotion();
  useEffect(() => { if (open) playSound('open'); }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
            onClick={onClose}
            style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(20,26,38,0.28)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
          />
          <div
            style={centered
              ? { position: 'fixed', zIndex: 51, left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 112px)', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }
              : { position: 'fixed', zIndex: 51, right: 18, bottom: 92 }}
          >
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.4 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.5, transition: { duration: 0.16 } }}
            transition={springBouncy}
            className="card-solid"
            style={{
              padding: 8, minWidth: 210, pointerEvents: 'auto',
              transformOrigin: centered ? 'bottom center' : 'bottom right',
            }}
          >
            {items.length === 0 && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '10px 12px', maxWidth: 220, lineHeight: 1.45 }}>
                Nothing to add here right now. Turn things back on in Settings, under What you use.
              </p>
            )}
            {items.map((it, i) => (
              <motion.button
                key={it.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...springSnappy, delay: 0.025 * (items.length - 1 - i) }}
                onClick={() => onPick(it.id)}
                className="press"
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                  padding: '10px 12px', borderRadius: 'var(--r-sm)', fontSize: 14, fontWeight: 500,
                  color: 'var(--text)', textAlign: 'left',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-tint)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
              >
                <span style={{
                  width: 30, height: 30, borderRadius: 'var(--r-sm)', background: 'var(--accent-soft)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon name={it.icon} size={16} style={{ color: 'var(--accent)' }} />
                </span>
                {it.label}
              </motion.button>
            ))}
          </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
