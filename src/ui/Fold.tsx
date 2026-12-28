// Folded sections: the less-used parts of a screen sit as one slim line each,
// and open in place with a tap. The choice is remembered per section.
import { useEffect, useRef, useState } from 'react';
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

// Another screen can ask a fold to open and come into view, even before its screen
// has been opened for the first time (the fold picks the request up when it appears).
const OPEN_FOLD_EVENT = 'lr:open-fold';
let pendingOpen: string | null = null;
export function openFold(id: string) {
  pendingOpen = id;
  saveOpen(id, true);
  window.dispatchEvent(new CustomEvent(OPEN_FOLD_EVENT, { detail: id }));
}

export function Fold({ id, icon, title, summary, tone = 'var(--accent)', children }: {
  id: string;
  icon: IconName;
  title: string;
  summary?: ReactNode;
  tone?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => readOpen(id));
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => {
      pendingOpen = null;
      setOpen(true);
      // Wait for the screen to switch over before scrolling to it.
      window.setTimeout(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120);
    };
    if (pendingOpen === id) show();
    const h = (e: Event) => { if ((e as CustomEvent<string>).detail === id) show(); };
    window.addEventListener(OPEN_FOLD_EVENT, h);
    return () => window.removeEventListener(OPEN_FOLD_EVENT, h);
  }, [id]);
  const toggle = () => {
    hapticTap();
    setOpen((v) => { saveOpen(id, !v); return !v; });
  };
  return (
    <div className="lr-fold" ref={rootRef} style={{ scrollMarginTop: 'calc(env(safe-area-inset-top) + 16px)' }}>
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

/**
 * Several folded sections as one quiet list: a single card with one row each,
 * showing its status on the right. Tapping a row opens it below the list.
 * One open at a time; the open one is remembered like a Fold.
 */
export type FoldListItem = { id: string; title: string; status?: ReactNode; children: ReactNode };

export function FoldList({ id, items }: { id: string; items: FoldListItem[] }) {
  const key = `list-${id}`;
  const [openId, setOpenId] = useState<string | null>(() => {
    try { return localStorage.getItem(KEY(key)); } catch { return null; }
  });
  const open = items.find((it) => it.id === openId) ?? null;
  const toggle = (next: string | null) => {
    hapticTap();
    setOpenId(next);
    try { if (next) localStorage.setItem(KEY(key), next); else localStorage.removeItem(KEY(key)); } catch { /* private mode */ }
  };
  if (items.length === 0) return null;
  return (
    <div className="lr-foldlist">
      <div className="card lr-foldlist-card">
        {items.map((it) => {
          const on = it.id === open?.id;
          return (
            <button
              key={it.id}
              type="button"
              className={`lr-foldlist-row press${on ? ' on' : ''}`}
              aria-expanded={on}
              onClick={() => toggle(on ? null : it.id)}
            >
              <span className="lr-foldlist-title">{it.title}</span>
              {it.status && <span className="lr-foldlist-status">{it.status}</span>}
              <Icon name={on ? 'ChevronUp' : 'ChevronDown'} size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </button>
          );
        })}
      </div>
      {open && (
        <div key={open.id} className="lr-fold-open lr-foldlist-open">
          {open.children}
          <button type="button" className="lr-fold-less" onClick={() => toggle(null)} aria-expanded="true">
            <Icon name="ChevronUp" size={14} /> Fold {open.title.toLowerCase()} away
          </button>
        </div>
      )}
    </div>
  );
}

/** A quiet link at the bottom of a screen to Settings > What you use. */
export function ChooseWhatShows({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      className="lr-fold-less"
      style={{ alignSelf: 'center', marginTop: 4, color: 'var(--text-muted)' }}
      onClick={() => { hapticTap(); onOpen(); openFold('set-features'); }}
    >
      <Icon name="Sliders" size={14} /> Choose what shows here
    </button>
  );
}
