import { AnimatePresence, motion } from 'framer-motion';
import { Icon } from './bits';
import { springSnappy, springBouncy } from './motion';

export type AddTarget = 'expense' | 'task' | 'weigh' | 'meal' | 'habit' | 'energy';

const ITEMS: { id: AddTarget; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'task', label: 'Task', icon: 'CalendarCheck' },
  { id: 'expense', label: 'Expense', icon: 'Wallet' },
  { id: 'meal', label: 'Meal', icon: 'ChefHat' },
  { id: 'weigh', label: 'Weigh-in', icon: 'Scale' },
  { id: 'energy', label: 'Energy check-in', icon: 'Battery' },
  { id: 'habit', label: 'Habit', icon: 'Heart' },
];

export function AddMenu({ open, onPick, onClose }: { open: boolean; onPick: (t: AddTarget) => void; onClose: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
            onClick={onClose}
            style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(20,26,38,0.28)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
          />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.94, transition: { duration: 0.15 } }}
            transition={springBouncy}
            className="card-solid"
            style={{
              position: 'fixed', zIndex: 51, right: 18, bottom: 92,
              padding: 8, minWidth: 190, transformOrigin: 'bottom right',
            }}
          >
            {ITEMS.map((it, i) => (
              <motion.button
                key={it.id}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...springSnappy, delay: 0.03 * i }}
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
                  width: 30, height: 30, borderRadius: 10, background: 'var(--accent-soft)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon name={it.icon} size={16} style={{ color: 'var(--accent)' }} />
                </span>
                {it.label}
              </motion.button>
            ))}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
