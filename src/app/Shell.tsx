import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/bits';
import type { IconName } from '../ui/bits';
import { springSoft } from '../ui/motion';
import { hapticTap } from '../lib/native';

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
    <nav
      aria-label="Main"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 20,
        background: 'var(--surface-solid)',
        borderTop: '1px solid var(--line)',
        borderRadius: '20px 20px 0 0',
        padding: '6px 8px calc(8px + env(safe-area-inset-bottom))',
        boxShadow: '0 -8px 28px rgba(0, 0, 0, 0.14)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', gap: 0, flex: 1, justifyContent: 'space-around' }}>
        {TABS.slice(0, 3).map((t) => (
          <NavIcon key={t.id} t={t} active={t.id === tab} onClick={() => { hapticTap(); onTab(t.id); }} />
        ))}
      </div>
      <div style={{ flexShrink: 0, padding: '0 4px' }}>{addSlot}</div>
      <div style={{ display: 'flex', gap: 0, flex: 1, justifyContent: 'space-around' }}>
        {TABS.slice(3).map((t) => (
          <NavIcon key={t.id} t={t} active={t.id === tab} onClick={() => { hapticTap(); onTab(t.id); }} />
        ))}
      </div>
    </nav>
  );
}

function NavIcon({ t, active, onClick }: { t: { id: TabId; label: string; icon: IconName }; active: boolean; onClick: () => void }) {
  return (
    <button
      key={t.id}
      aria-label={t.label}
      onClick={onClick}
      className="press"
      style={{ position: 'relative', width: 44, height: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      <span
        aria-hidden
        style={{
          position: 'absolute',
          top: 2,
          width: 38,
          height: 34,
          borderRadius: 12,
          background: active ? 'var(--accent-soft)' : 'transparent',
          transition: 'background 110ms ease',
        }}
      />
      <span style={{ position: 'relative', display: 'flex' }}>
        <Icon name={t.icon} size={18} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
      </span>
      <span style={{ position: 'relative', fontSize: 9, fontWeight: 500, color: active ? 'var(--text)' : 'var(--text-muted)' }}>{t.label}</span>
    </button>
  );
}

export function Shell({
  tab, onTab, panels, fab, name,
}: {
  tab: TabId;
  onTab: (t: TabId) => void;
  panels: { id: TabId; node: React.ReactNode }[];
  fab?: React.ReactNode;
  name: string;
}) {
  const isDesktop = useIsDesktop();
  const scrollRefs = useRef<Partial<Record<TabId, HTMLElement | null>>>({});
  // Slide the new tab in from the side it sits on in the tab bar.
  const lastTab = useRef(tab);
  const slideFrom = useRef<'left' | 'right'>('right');
  if (lastTab.current !== tab) {
    const order = panels.map((x) => x.id);
    slideFrom.current = order.indexOf(tab) >= order.indexOf(lastTab.current) ? 'right' : 'left';
    lastTab.current = tab;
  }

  const handleTab = (next: TabId) => {
    if (next === tab) {
      scrollRefs.current[next]?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    onTab(next);
  };

  return (
    <div style={{ position: 'relative', zIndex: 1, width: '100%', height: '100%', display: 'flex', overflowX: 'hidden' }}>
      {isDesktop && <Sidebar tab={tab} onTab={handleTab} name={name} />}
      {!isDesktop && (
        <div
          aria-hidden
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            height: 'calc(12px + env(safe-area-inset-top))',
            background: 'linear-gradient(to bottom, var(--bg) 65%, transparent)',
            pointerEvents: 'none',
            zIndex: 15,
          }}
        />
      )}
      <div style={{ position: 'relative', flex: 1, minWidth: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
        {panels.map((p) => {
          const active = p.id === tab;
          return (
            <section
              key={p.id}
              ref={(el) => { scrollRefs.current[p.id] = el; }}
              className={active ? `scroll-y lr-tab-active lr-from-${slideFrom.current}` : 'scroll-y'}
              aria-hidden={!active}
              style={{
                display: active ? 'block' : 'none',
                width: '100%',
                height: '100%',
                overflowX: 'hidden',
              }}
            >
              <div
                className="page-pad"
                style={{
                  minHeight: '100%',
                  width: '100%',
                  padding: isDesktop
                    ? '18px 18px 110px'
                    : 'calc(16px + env(safe-area-inset-top)) 12px calc(86px + env(safe-area-inset-bottom))',
                }}
              >
                {p.node}
              </div>
            </section>
          );
        })}
      </div>
      {!isDesktop && <BottomBar tab={tab} onTab={handleTab} addSlot={fab} />}
    </div>
  );
}
