import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './bits';
import type { IconName } from './bits';
import { springSnappy } from './motion';
import type { TabId } from '../app/Shell';
import type { AddTarget } from './AddMenu';

interface Action {
  id: string;
  label: string;
  hint?: string;
  icon: IconName;
  group: string;
  run: () => void;
}

export function Palette({
  open, onClose, onNavigate, onQuickAdd, shownTab = () => true, shownAdd = () => true,
}: {
  open: boolean; onClose: () => void; onNavigate: (t: TabId) => void; onQuickAdd: (t: AddTarget) => void;
  /** Only what you use (Settings > What you use). */
  shownTab?: (t: TabId) => boolean; shownAdd?: (t: AddTarget) => boolean;
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setQ(''); setSel(0); setTimeout(() => inputRef.current?.focus(), 40); }
  }, [open]);

  const actions: Action[] = useMemo(() => [
    { id: 'nav-today', label: 'Go to Today', icon: 'Home', group: 'Navigate', run: () => onNavigate('home') },
    { id: 'nav-focus', label: 'Go to Mind', icon: 'Brain', group: 'Navigate', run: () => onNavigate('focus') },
    { id: 'nav-health', label: 'Go to Body', icon: 'Heart', group: 'Navigate', run: () => onNavigate('health') },
    { id: 'nav-money', label: 'Go to Income', icon: 'Wallet', group: 'Navigate', run: () => onNavigate('money') },
    { id: 'nav-meals', label: 'Go to Meals', icon: 'ChefHat', group: 'Navigate', run: () => onNavigate('meals') },
    { id: 'nav-plans', label: 'Go to Plans', icon: 'CalendarCheck', group: 'Navigate', run: () => onNavigate('plans') },
    { id: 'nav-life', label: 'Go to Out and people', icon: 'Sun', group: 'Navigate', run: () => onNavigate('life') },
    { id: 'nav-settings', label: 'Go to Settings', icon: 'Settings', group: 'Navigate', run: () => onNavigate('settings') },
    { id: 'add-task', label: 'Add task', icon: 'CalendarCheck', group: 'Quick add', run: () => onQuickAdd('task') },
    { id: 'add-expense', label: 'Add expense', icon: 'Wallet', group: 'Quick add', run: () => onQuickAdd('expense') },
    { id: 'add-weigh', label: 'Log weigh-in', icon: 'Scale', group: 'Quick add', run: () => onQuickAdd('weigh') },
    { id: 'add-meal', label: 'Add meal to plan', icon: 'ChefHat', group: 'Quick add', run: () => onQuickAdd('meal') },
    { id: 'add-energy', label: 'Log energy check-in', icon: 'Battery', group: 'Quick add', run: () => onQuickAdd('energy') },
    { id: 'add-habit', label: 'Create habit', icon: 'Heart', group: 'Quick add', run: () => onQuickAdd('habit') },
  ], [onNavigate, onQuickAdd]);

  const inUse = (a: Action) =>
    a.id.startsWith('nav-') ? shownTab((a.id === 'nav-today' ? 'home' : a.id.slice(4)) as TabId)
      : a.id.startsWith('add-') ? shownAdd(a.id.slice(4) as AddTarget) : true;
  const filtered = actions.filter(inUse).filter((a) =>
    a.label.toLowerCase().includes(q.toLowerCase()) || a.group.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => { setSel(0); }, [q]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
      <motion.div
        key="palette-backdrop"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(20,26,38,0.4)',
          backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
          display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '14vh',
        }}
      >
        <motion.div
          initial={{ y: -16, scale: 0.97, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          exit={{ y: -12, scale: 0.98, opacity: 0, transition: { duration: 0.12 } }}
          transition={springSnappy}
          className="card-solid"
          style={{ width: '100%', maxWidth: 520, overflow: 'hidden', borderRadius: 'var(--r-lg)' }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label="Command palette"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 18px', borderBottom: '1px solid var(--line)' }}>
            <Icon name="Search" size={18} style={{ color: 'var(--text-muted)' }} />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Type a command or search…"
              style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 15 }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, filtered.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                if (e.key === 'Enter') { e.preventDefault(); filtered[sel]?.run(); onClose(); }
                if (e.key === 'Escape') onClose();
              }}
            />
            <kbd style={{ fontSize: 11, color: 'var(--text-muted)', border: '1px solid var(--line-strong)', borderRadius: 6, padding: '2px 7px' }}>esc</kbd>
          </div>
          <div className="scroll-y" style={{ maxHeight: 340, padding: 6 }}>
            {filtered.length === 0 && (
              <p style={{ padding: '18px', fontSize: 14, color: 'var(--text-muted)', textAlign: 'center' }}>Nothing matches "{q}".</p>
            )}
            {filtered.map((a, i) => (
              <button
                key={a.id}
                onClick={() => { a.run(); onClose(); }}
                onMouseEnter={() => setSel(i)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
                  padding: '10px 12px', borderRadius: 'var(--r-sm)',
                  background: i === sel ? 'var(--fill-ghost-selected, var(--surface-tint-strong))' : 'transparent',
                }}
              >
                <span style={{
                  width: 30, height: 30, borderRadius: 'var(--r-sm)', background: 'var(--accent-soft)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  <Icon name={a.icon} size={15} style={{ color: 'var(--accent)' }} />
                </span>
                <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>{a.label}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{a.group}</span>
              </button>
            ))}
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}
