import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, addDays, weekdayShort } from '../../lib/date';
import { pausesToday } from '../../lib/selectors';
import { Card, Icon } from '../../ui/bits';
import { StaggerItem, springSnappy } from '../../ui/motion';

/**
 * Quiet automations — small kindnesses the app does on its own.
 *
 * All of them are state machines over the store, deliberately *quiet*:
 * they never pop a modal, they surface as toasts or dashboard lines.
 * The master switch (`settings.automationsEnabled`) turns them all off.
 *
 *  1. Yesterday rollover     — yesterday's unfinished tasks get one graceful
 *                              "carry forward" toast (undoable), once a day.
 *  2. Shopping digest        — morning nudge when the list has unchecked
 *                              items: "5 things to pick up today".
 *  3. Focus ignition         — finishing a focus block suggests logging
 *                              energy while it's still fresh (via toast).
 *  4. Win counter            — interceptor pauses today unlock a small
 *                              congratulation at 3+ (fires once per day).
 */

const ROLLOVER_KEY = 'lr-auto-rollover-day';
const SHOPPING_KEY = 'lr-auto-shopping-day';
const WIN_KEY = 'lr-auto-win-day';
const IGNITION_KEY = 'lr-auto-ignition-day';

function claimDailyToast(key: string, today: string): boolean {
  try {
    if (localStorage.getItem(key) === today || sessionStorage.getItem(key) === today) return false;
    localStorage.setItem(key, today);
    sessionStorage.setItem(key, today);
  } catch { /* private mode */ }
  return true;
}

export function useAutomations() {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const fired = useRef({ rollover: '', shopping: '', win: '' });

  // 1. Yesterday rollover — once per day, ~8:00–12:00 window.
  useEffect(() => {
    if (!data.settings.automationsEnabled) return;
    if (fired.current.rollover === today) return;
    const hour = new Date().getHours();
    if (hour < 7 || hour >= 14) return;

    const stale = data.tasks.filter((t) => !t.done && t.date && t.date < today);
    if (stale.length === 0) return;

    // Don't fire again for the same day, even if the user dismisses.
    fired.current.rollover = today;
    if (!claimDailyToast(ROLLOVER_KEY, today)) return;

    toast(
      `${stale.length} unfinished task${stale.length === 1 ? '' : 's'} from yesterday — carried forward`,
      () => update((d) => {
        for (const t of stale) {
          const orig = d.tasks.find((x) => x.id === t.id);
          if (orig) orig.date = t.date;
        }
      }),
    );
    update((d) => {
      for (const t of stale) {
        const orig = d.tasks.find((x) => x.id === t.id);
        if (orig) orig.date = today;
      }
    });
  }, [data.settings.automationsEnabled, data.tasks, today, toast, update]);

  // 2. Morning shopping digest — once per day, when the list is waiting.
  useEffect(() => {
    if (!data.settings.automationsEnabled) return;
    if (fired.current.shopping === today) return;
    const hour = new Date().getHours();
    if (hour < 8 || hour >= 13) return;

    const items = data.shopping.filter((s) => !s.checked);
    if (items.length < 3) return; // 1–2 items aren't worth an interruption

    fired.current.shopping = today;
    if (!claimDailyToast(SHOPPING_KEY, today)) return;
    toast(`${items.length} things on the shopping list — a quick trip clears it`);
  }, [data.settings.automationsEnabled, data.shopping, today, toast]);

  // 4. Interceptor win celebration — 3+ pauses in a day, once per day.
  useEffect(() => {
    if (!data.settings.automationsEnabled || !data.settings.interceptorEnabled) return;
    if (fired.current.win === today) return;

    const n = pausesToday(data);
    if (n < 3) return;

    fired.current.win = today;
    if (!claimDailyToast(WIN_KEY, today)) return;
    toast(`${n} wins over the feed today. The feed is losing.`);
  }, [data.settings.automationsEnabled, data.settings.interceptorEnabled, data.pauses, data, today, toast]);
}

// 3. Focus ignition — exported so Life's focus timer can call it when a
//    block completes. One toast, suggesting the energy check-in while the
//    state is fresh. Returns true if it fired (for tests / callers that care).
export function useFocusIgnition() {
  const { data } = useStore();
  const toast = useToast();
  return () => {
    if (!data.settings.automationsEnabled) return false;
    if (!claimDailyToast(IGNITION_KEY, todayISO())) return false;
    toast('Focus block done — how\'s your energy now? A 5-second check-in catches it.');
    return true;
  };
}

// ==================== Settings overview card ====================
// A small, honest list of what the app is currently doing on its own —
// every automation visible, every one switchable.

export function AutomationsCard() {
  const { data, update } = useStore();
  const [showDetail, setShowDetail] = useState(false);

  const lines = [
    { id: 'rollover', icon: 'CalendarCheck' as const, name: 'Carry forward', body: "Yesterday's unfinished tasks move to today, with undo — once a day, mid-morning." },
    { id: 'shopping', icon: 'ShoppingCart' as const, name: 'Shopping digest', body: 'A morning reminder when 3+ items are waiting on the list.' },
    { id: 'ignition', icon: 'Bolt' as const, name: 'Focus ignition', body: 'After a focus block, one gentle prompt to log energy while it\'s fresh.' },
    { id: 'wins', icon: 'Shield' as const, name: 'Pause celebration', body: 'Three or more interceptor pauses in a day earns a quiet nod.' },
  ];

  const on = data.settings.automationsEnabled;

  return (
    <StaggerItem>
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Icon name="Wand" size={16} style={{ color: 'var(--accent)' }} />
            <p style={{ fontSize: 14, fontWeight: 500 }}>Quiet automations</p>
          </div>
          <button
            role="switch"
            aria-checked={on}
            aria-label="Enable quiet automations"
            onClick={() => update((d) => { d.settings.automationsEnabled = !d.settings.automationsEnabled; })}
            className="press"
            style={{
              width: 44, height: 26, borderRadius: 'var(--r-pill)', flexShrink: 0,
              background: on ? 'var(--accent)' : 'var(--surface-tint-strong)',
              border: '1px solid var(--line)',
              position: 'relative',
            }}
          >
            <motion.span
              layout
              transition={springSnappy}
              style={{
                position: 'absolute', top: 2, left: on ? 20 : 2,
                width: 20, height: 20, borderRadius: '50%',
                background: on ? 'var(--accent-contrast)' : 'var(--surface-solid)',
                boxShadow: 'var(--shadow-card)',
              }}
            />
          </button>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: showDetail ? 12 : 0, lineHeight: 1.5 }}>
          {on
            ? 'The app does a few small kindnesses on its own. Nothing pops up; everything is undoable.'
            : 'Automations are off — the app only ever responds to you.'}
        </p>
        {showDetail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: on ? 1 : 0.5 }}>
            {lines.map((l) => (
              <div key={l.id} style={{ display: 'flex', gap: 11, alignItems: 'flex-start' }}>
                <span style={{
                  width: 28, height: 28, borderRadius: 10, flexShrink: 0, marginTop: 1,
                  background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon name={l.icon} size={14} style={{ color: 'var(--accent)' }} />
                </span>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500 }}>{l.name}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>{l.body}</p>
                </div>
              </div>
            ))}
          </div>
        )}
        <button
          onClick={() => setShowDetail((v) => !v)}
          style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 500, marginTop: showDetail ? 12 : 8 }}
        >
          {showDetail ? 'Show less' : `What it does (${lines.length})`}
        </button>
      </Card>
    </StaggerItem>
  );
}

// Week strip used by the Automations card in Settings — shows at a glance
// which days had interceptor pauses this week.
export function PauseWeekStrip() {
  const { data } = useStore();
  const week = Array.from({ length: 7 }, (_, i) => addDays(todayISO(), -6 + i));
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {week.map((d) => {
        const n = data.pauses.filter((p) => p.date === d).length;
        return (
          <div key={d} style={{ flex: 1, textAlign: 'center' }}>
            <div style={{
              height: 30, borderRadius: 8, position: 'relative', overflow: 'hidden',
              background: 'var(--surface-tint)',
              border: d === todayISO() ? '1.5px solid var(--accent)' : '1px solid transparent',
            }}>
              {n > 0 && (
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.min(100, n * 25)}%` }}
                  transition={springSnappy}
                  style={{ position: 'absolute', bottom: 0, width: '100%', background: 'var(--accent-soft)' }}
                />
              )}
              <span className="num" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11.5, fontWeight: n > 0 ? 500 : 400, color: n > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>
                {n > 0 ? n : '·'}
              </span>
            </div>
            <p style={{ fontSize: 9.5, color: 'var(--text-muted)', marginTop: 4 }}>{weekdayShort(d)[0]}</p>
          </div>
        );
      })}
    </div>
  );
}
