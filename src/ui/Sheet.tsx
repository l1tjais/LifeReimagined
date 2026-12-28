import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import type { ReactNode } from 'react';
import { easeSilk, springGentle, springSoft } from './motion';
import { Icon } from './bits';
import { playSound } from '../lib/sound';

export function Sheet({
  open, onClose, title, children, maxWidth = 460,
}: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; maxWidth?: number;
}) {
  const dragControls = useDragControls();

  useEffect(() => {
    if (open) playSound('open');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);

  // Drawn at the top of the page, so a sheet always covers the bottom bar, wherever it is opened from.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: easeSilk }}
          onClick={onClose}
          style={{
            position: 'fixed', inset: 0, zIndex: 60,
            background: 'rgba(20, 26, 38, 0.35)',
            backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 64, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 44, opacity: 0, scale: 0.985, transition: { duration: 0.28, ease: easeSilk } }}
            transition={springGentle}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={(_e, info) => {
              if (info.offset.y > 90 || info.velocity.y > 500) onClose();
            }}
            onClick={(e) => e.stopPropagation()}
            className="card-solid scroll-y"
            style={{
              width: '100%', maxWidth, maxHeight: '86vh',
              borderRadius: 'var(--r-lg) var(--r-lg) 0 0',
              padding: '10px 22px calc(24px + env(safe-area-inset-bottom))',
              margin: '0 auto',
            }}
          >
            <div
              onPointerDown={(e) => dragControls.start(e)}
              style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 6px', cursor: 'grab', touchAction: 'none' }}
              title="Drag down to close"
            >
              <div style={{ width: 42, height: 4, borderRadius: 'var(--r-pill)', background: 'var(--line-strong)' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 16px' }}>
              <h2 style={{ fontSize: 17, fontWeight: 500 }}>{title}</h2>
              <button
                onClick={onClose}
                aria-label="Close"
                className="press"
                style={{
                  width: 32, height: 32, borderRadius: 'var(--r-pill)',
                  background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Icon name="X" size={16} />
              </button>
            </div>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...springSoft, delay: 0.06 }}
            >
              {children}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// ---------- Form field ----------
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: 14 }}>
      <span className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface-tint)',
  border: '1px solid var(--line)',
  borderRadius: 'var(--r-sm)',
  padding: '10px 12px',
  fontSize: 14,
  outline: 'none',
  transition: 'border-color var(--dur-fast), background var(--dur-fast)',
};

export const TextInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    style={{ ...inputStyle, ...props.style }}
    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--accent)'; props.onFocus?.(e); }}
    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; props.onBlur?.(e); }}
  />
);

export const NumberInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    type="number"
    inputMode="decimal"
    step="any"
    {...props}
    style={{ ...inputStyle, ...props.style }}
    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--accent)'; props.onFocus?.(e); }}
    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; props.onBlur?.(e); }}
  />
);

export const Select = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select
    {...props}
    style={{ ...inputStyle, appearance: 'none', ...props.style }}
    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--accent)'; props.onFocus?.(e); }}
    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; props.onBlur?.(e); }}
  />
);

export const TextArea = (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea
    rows={2}
    {...props}
    style={{ ...inputStyle, resize: 'vertical', ...props.style }}
    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--accent)'; props.onFocus?.(e); }}
    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; props.onBlur?.(e); }}
  />
);
