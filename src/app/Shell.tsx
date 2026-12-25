import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/bits';
import type { IconName } from '../ui/bits';
import { easeSilk, springSoft } from '../ui/motion';

export type TabId = 'home' | 'health' | 'money' | 'meals' | 'plans' | 'life' | 'settings';

export const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Today', icon: 'Home' },
  { id: 'health', label: 'Health', icon: 'Heart' },
  { id: 'money', label: 'Money', icon: 'Wallet' },
  { id: 'meals', label: 'Meals', icon: 'ChefHat' },
  { id: 'plans', label: 'Plans', icon: 'CalendarCheck' },
  { id: 'life', label: 'Life', icon: 'Sun' },
];

const useMedia = (q: string): boolean => {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
};

export const useIsDesktop = () => useMedia('(min-width: 900px)');

function Sidebar({ tab, onTab, name }: { tab: TabId; onTab: (t: TabId) => void; name: string }) {
  return (
    <nav
      aria-label="Main"
      className="card"
      style={{
        width: 224, margin: 14, marginRight: 0, display: 'flex', flexDirection: 'column',
        padding: '18px 12px', flexShrink: 0, borderRadius: 'var(--r-lg)', zIndex: 2,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 10px 20px' }}>
        <div style={{
          width: 34, height: 34, borderRadius: 12,
          background: 'var(--hero-grad)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon name="Sun" size={17} style={{ color: 'var(--hero-glow)' }} />
        </div>
        <div>
          <p style={{ fontSize: 13.5, fontWeight: 500, letterSpacing: '-0.01em' }}>LifeReimagined</p>
          <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{name}</p>
        </div>
      </div>

      {TABS.map((t) => {
        const active = t.id === tab;
        return (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            className="press"
            style={{
              position: 'relative', display: 'flex', alignItems: 'center', gap: 11,
              padding: '10px 12px', borderRadius: 'var(--r-sm)', marginBottom: 2,
              color: active ? 'var(--text)' : 'var(--text-secondary)',
              fontSize: 13.5, fontWeight: 500, textAlign: 'left',
            }}
          >
            {active && (
              <motion.span
                layoutId="sidebar-pill"
                transition={springSoft}
                style={{
                  position: 'absolute', inset: 0, borderRadius: 'var(--r-sm)',
                  background: 'var(--surface-glass-strong)', boxShadow: 'var(--shadow-card)',
                  border: '1px solid var(--line)',
                }}
              />
            )}
            <span style={{ position: 'relative', display: 'flex' }}>
              <Icon name={t.icon} size={18} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
            </span>
            <span style={{ position: 'relative' }}>{t.label}</span>
          </button>
        );
      })}

      <div style={{ marginTop: 'auto' }}>
        <button
          onClick={() => onTab('settings')}
          className="press"
          style={{
            position: 'relative', display: 'flex', alignItems: 'center', gap: 11,
            padding: '10px 12px', borderRadius: 'var(--r-sm)', width: '100%',
            color: tab === 'settings' ? 'var(--text)' : 'var(--text-secondary)',
            fontSize: 13.5, fontWeight: 500,
          }}
        >
          {tab === 'settings' && (
            <motion.span
              layoutId="sidebar-pill"
              transition={springSoft}
              style={{
                position: 'absolute', inset: 0, borderRadius: 'var(--r-sm)',
                background: 'var(--surface-glass-strong)', boxShadow: 'var(--shadow-card)',
                border: '1px solid var(--line)',
              }}
            />
          )}
          <span style={{ position: 'relative', display: 'flex' }}>
            <Icon name="Settings" size={18} style={{ color: tab === 'settings' ? 'var(--accent)' : 'var(--text-muted)' }} />
          </span>
          <span style={{ position: 'relative' }}>Settings</span>
        </button>
      </div>
    </nav>
  );
}

function BottomBar({ tab, onTab, addSlot }: { tab: TabId; onTab: (t: TabId) => void; addSlot?: React.ReactNode }) {
  return (
    <motion.nav
      aria-label="Main"
      initial={{ y: 80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ ...springSoft, delay: 0.14 }}
      className="card"
      style={{
        position: 'fixed', left: 12, right: 12, bottom: 'calc(10px + env(safe-area-inset-bottom))',
        zIndex: 20, borderRadius: 'var(--r-lg)', padding: '8px 10px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', gap: 0, flex: 1, justifyContent: 'space-around' }}>
        {TABS.slice(0, 3).map((t) => (
          <NavIcon key={t.id} t={t} active={t.id === tab} onClick={() => onTab(t.id)} />
        ))}
      </div>
      <div style={{ flexShrink: 0, padding: '0 4px' }}>{addSlot}</div>
      <div style={{ display: 'flex', gap: 0, flex: 1, justifyContent: 'space-around' }}>
        {TABS.slice(3).map((t) => (
          <NavIcon key={t.id} t={t} active={t.id === tab} onClick={() => onTab(t.id)} />
        ))}
      </div>
    </motion.nav>
  );
}

function NavIcon({ t, active, onClick }: { t: { id: TabId; label: string; icon: IconName }; active: boolean; onClick: () => void }) {
  return (
    <button
      key={t.id}
      aria-label={t.label}
      onClick={onClick}
      className="press"
      style={{ position: 'relative', width: 42, height: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      {active && (
        <motion.span
          layoutId="bottom-pill"
          transition={springSoft}
          style={{
            position: 'absolute', top: 2, width: 36, height: 36, borderRadius: 12,
            background: 'var(--accent-soft)',
          }}
        />
      )}
      <span style={{ position: 'relative', display: 'flex' }}>
        <Icon name={t.icon} size={18} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
      </span>
      <span style={{ position: 'relative', fontSize: 9, fontWeight: 500, color: active ? 'var(--text)' : 'var(--text-muted)' }}>{t.label}</span>
    </button>
  );
}

export function Shell({
  tab, onTab, children, fab, name,
}: {
  tab: TabId; onTab: (t: TabId) => void; children: React.ReactNode; fab?: React.ReactNode; name: string;
}) {
  const isDesktop = useIsDesktop();
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  return (
    <div style={{ position: 'relative', zIndex: 1, height: '100%', display: 'flex' }}>
      {isDesktop && <Sidebar tab={tab} onTab={onTab} name={name} />}
      <main ref={mainRef} className="scroll-y" style={{ flex: 1, minWidth: 0 }}>
        <AnimatePresenceHelper tab={tab}>{children}</AnimatePresenceHelper>
      </main>
      {!isDesktop && <BottomBar tab={tab} onTab={onTab} addSlot={fab} />}
    </div>
  );
}

// Page transition wrapper — subtle fade/slide on tab change
import { AnimatePresence } from 'framer-motion';

function AnimatePresenceHelper({ tab, children }: { tab: TabId; children: React.ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 10, scale: 0.992, filter: 'blur(5px)' }}
        animate={{
          opacity: 1,
          y: 0,
          scale: 1,
          filter: 'blur(0px)',
          transition: { duration: 0.44, ease: easeSilk },
        }}
        exit={{
          opacity: 0,
          y: -6,
          scale: 0.995,
          filter: 'blur(3px)',
          transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
        }}
        style={{ minHeight: '100%', padding: 'calc(16px + env(safe-area-inset-top)) 18px calc(110px + env(safe-area-inset-bottom))' }}
        className="page-pad"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
