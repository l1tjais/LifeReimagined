// Folded sections: the less-used parts of a screen sit as one slim line each,
// and open in place with a tap. The choice is remembered per section.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon } from './bits';
import type { IconName } from './bits';
import { hapticTap } from '../lib/native';

const KEY = (id: string) => `lr-fold-${id}`;
const readOpen = (id: string): boolean => {
  try { return localStorage.getItem(KEY(id)) === '1'; } catch { return false; }
};
const saveOpen = (id: string, open: boolean) => {
  try { if (open) localStorage.setItem(KEY(id), '1'); else localStorage.removeItem(KEY(id)); } catch { /* private mode */ }
};

export function Fold({ id, icon, title, summary, tone = 'var(--accent)', children }: {
  id: string;
  icon: IconName;
  title: string;
  summary?: ReactNode;
  tone?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => readOpen(id));
  const toggle = () => {
    hapticTap();
    setOpen((v) => { saveOpen(id, !v); return !v; });
  };
  return (
    <div className="lr-fold">
      <AnimatePresence initial={false} mode="wait">
        {open ? (
          <div key="open" className="lr-fold-open">
            {children}
            <button type="button" className="lr-fold-less" onClick={toggle} aria-expanded="true">
              <Icon name="ChevronUp" size={14} /> Fold {title.toLowerCase()} away
            </button>
          </div>
        ) : (
          <motion.button
            key="closed"
            type="button"
            className="card lr-fold-row press"
            onClick={toggle}
            aria-expanded="false"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
          >
            <span className="lr-fold-icon" style={{ color: tone, background: `color-mix(in srgb, ${tone} 13%, transparent)` }}>
              <Icon name={icon} size={17} />
            </span>
            <span className="lr-fold-text">
              <span className="lr-fold-title">{title}</span>
              {summary && <span className="lr-fold-summary">{summary}</span>}
            </span>
            <Icon name="ChevronDown" size={17} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A small grey heading above a group of folds. */
export function FoldLabel({ children }: { children: ReactNode }) {
  return <p className="lr-fold-label">{children}</p>;
}
