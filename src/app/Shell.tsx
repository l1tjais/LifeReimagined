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

// Phone: four tabs and the add button. Life and Meals live inside Health, behind a small switch at the top.
const PHONE_TABS: TabId[] = ['home', 'health', 'money', 'plans'];
export const PHONE_GROUPS: Partial<Record<TabId, TabId[]>> = { health: ['health', 'life', 'meals'] };
const groupOf = (t: TabId): TabId => (Object.entries(PHONE_GROUPS).find(([, g]) => g?.includes(t))?.[0] as TabId | undefined) ?? t;

function BottomBar({ tab, onTab, addSlot }: { tab: TabId; onTab: (t: TabId) => void; addSlot?: React.ReactNode }) {
  const tabs = PHONE_TABS.map((id) => TABS.find((t) => t.id === id)!);
  const activeGroup = groupOf(tab);
  // Coming back to Health opens the part you were last on (Health, Meals or Life).
  const lastInGroup = useRef<Partial<Record<TabId, TabId>>>({});
  if (activeGroup !== tab) lastInGroup.current[activeGroup] = tab;
  else if (PHONE_GROUPS[tab]) lastInGroup.current[tab] = tab;
  const go = (id: TabId) => {
    hapticTap();
    onTab(id === activeGroup ? id : (lastInGroup.current[id] ?? id));
  };
  return (
    <nav aria-label="Main" className="lr-bottombar">
      {tabs.slice(0, 2).map((t) => <NavIcon key={t.id} t={t} active={t.id === activeGroup} onClick={() => go(t.id)} />)}
      <div className="lr-bottombar-add">{addSlot}</div>
      {tabs.slice(2).map((t) => <NavIcon key={t.id} t={t} active={t.id === activeGroup} onClick={() => go(t.id)} />)}
    </nav>
  );
}

function NavIcon({ t, active, onClick }: { t: { id: TabId; label: string; icon: IconName }; active: boolean; onClick: () => void }) {
  return (
    <button
      aria-label={t.label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`press lr-navicon${active ? ' on' : ''}`}
    >
      <Icon name={t.icon} size={23} />
      <span>{t.label}</span>
    </button>
  );
}

// The small switch at the top of Health / Meals / Life on the phone.
function GroupSwitch({ tab, onTab }: { tab: TabId; onTab: (t: TabId) => void }) {
  const group = PHONE_GROUPS[groupOf(tab)];
  if (!group) return null;
  return (
    <div className="lr-groupswitch" role="tablist">
      {group.map((id) => {
        const t = TABS.find((x) => x.id === id)!;
        const on = id === tab;
        return (
          <button key={id} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => { if (!on) { hapticTap(); onTab(id); } }}>
            {on && <motion.span layoutId="lr-groupswitch-pill" className="lr-groupswitch-pill" transition={springSoft} />}
            <span className="lr-groupswitch-in"><Icon name={t.icon} size={15} /> {t.label}</span>
          </button>
        );
      })}
    </div>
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
            // Only as tall as the status bar, so the app runs all the way up behind the camera.
            // No blur: blurring a bright button underneath smeared it into a smudge with a hard edge.
            // A near-solid strip that fades out over a few pixels keeps the clock readable instead.
            height: 'calc(env(safe-area-inset-top) + 10px)',
            background: 'linear-gradient(to bottom, color-mix(in srgb, var(--bg) 94%, transparent) 0, color-mix(in srgb, var(--bg) 94%, transparent) calc(100% - 10px), transparent 100%)',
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
                    : 'calc(14px + env(safe-area-inset-top)) 16px calc(92px + env(safe-area-inset-bottom))',
                }}
              >
                {!isDesktop && <GroupSwitch tab={p.id} onTab={handleTab} />}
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
