import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { Button, Icon } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { springSnappy, springSoft } from '../../ui/motion';

const TOUR_STEPS: { icon: IconName; title: string; body: string; tip: string }[] = [
  {
    icon: 'Home',
    title: 'Living Context',
    body: 'Tap the context badge right under your greeting to switch between At home, At work, Commuting, and Outdoors.',
    tip: 'Outdoors mode hides Money and Plans so the app gets out of your way.',
  },
  {
    icon: 'Search',
    title: 'Command Palette & Quick Add',
    body: 'Press Ctrl+K (or Ctrl+Shift+L anywhere on Windows) to jump to any screen or add a task, expense, meal, or energy check-in in seconds.',
    tip: 'On phones, use the glowing + button in the bottom bar.',
  },
  {
    icon: 'Sun',
    title: 'Mind, Body, Income',
    body: 'Mind has your mood, the focus timer, screen time, the pause before apps, what you are learning and looking back. Body has habits, sleep, water and meals. Income has what comes in and what goes out. Out and people has walks, places and friends.',
    tip: 'Everything here is built to pull you away from the screen, not keep you in it.',
  },
  {
    icon: 'MoonStars',
    title: 'Day Seal & Soft Curtain',
    body: 'When evening arrives, the soft curtain tucks Money and Plans away until morning. Tap "Seal the day" when you are done working.',
    tip: 'You can replay this tour or adjust any guardrail in Settings.',
  },
];

export function Tour() {
  const { update } = useStore();
  const [step, setStep] = useState(0);

  const finish = () => {
    update((d) => { d.settings.tourSeen = true; });
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = TOUR_STEPS[step];

  return (
    <AnimatePresence>
      <motion.div
        key="tour-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={finish}
        style={{
          position: 'fixed', inset: 0, zIndex: 96,
          background: 'rgba(16, 20, 30, 0.56)',
          backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
        }}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Quick tour"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.97 }}
          transition={springSoft}
          onClick={(e) => e.stopPropagation()}
          className="card-solid"
          style={{ width: '100%', maxWidth: 420, padding: '28px 26px 22px', borderRadius: 'var(--r-lg)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {TOUR_STEPS.map((_, i) => (
                <motion.span
                  key={i}
                  animate={{ width: i === step ? 20 : 6, background: i <= step ? 'var(--accent)' : 'var(--surface-tint-strong)' }}
                  transition={springSnappy}
                  style={{ height: 6, borderRadius: 'var(--r-pill)', display: 'block' }}
                />
              ))}
            </div>
            <button type="button" onClick={finish} style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
              Skip
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={springSoft}
              style={{ textAlign: 'center' }}
            >
              <div style={{
                width: 52, height: 52, borderRadius: 'var(--r-md)', margin: '0 auto 16px',
                background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name={current.icon} size={24} style={{ color: 'var(--accent)' }} />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 500, letterSpacing: '-0.02em' }}>{current.title}</h2>
              <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.6 }}>
                {current.body}
              </p>
              <p style={{ fontSize: 12, color: 'var(--sand)', marginTop: 12, lineHeight: 1.5 }}>
                {current.tip}
              </p>
            </motion.div>
          </AnimatePresence>

          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep((s) => s - 1)} style={{ flex: 1, justifyContent: 'center' }}>
                Back
              </Button>
            )}
            <Button
              onClick={() => (step === TOUR_STEPS.length - 1 ? finish() : setStep((s) => s + 1))}
              style={{ flex: step > 0 ? 2 : 1, justifyContent: 'center' }}
            >
              {step === TOUR_STEPS.length - 1 ? 'Got it' : 'Next'}
              <Icon name="ChevronRight" size={15} />
            </Button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
