import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { easeSilk } from '../../ui/motion';

/**
 * Fast, silky daily launch reveal (~680ms, non-blocking).
 * Shown ONLY to returning onboarded users on initial app mount.
 */
export function LaunchSplash() {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(!reduced);

  useEffect(() => {
    if (reduced) {
      setVisible(false);
      return;
    }
    const t = window.setTimeout(() => setVisible(false), 680);
    return () => window.clearTimeout(t);
  }, [reduced]);

  if (reduced) return null;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="daily-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.42, ease: easeSilk } }}
          style={{
            position: 'fixed', inset: 0, zIndex: 110,
            background: 'var(--bg)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <motion.div
            initial={{ scale: 0.88, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.06, opacity: 0, filter: 'blur(4px)', transition: { duration: 0.36, ease: easeSilk } }}
            transition={{ duration: 0.56, ease: easeSilk }}
            style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {/* Expanding soft halo */}
            <motion.span
              aria-hidden
              initial={{ scale: 0.65, opacity: 0.42 }}
              animate={{ scale: 1.75, opacity: 0 }}
              transition={{ duration: 0.68, ease: easeSilk }}
              style={{
                position: 'absolute', width: 78, height: 78, borderRadius: '50%',
                border: '1.5px solid var(--accent)',
              }}
            />
            <div
              style={{
                width: 72, height: 72, borderRadius: 24,
                background: 'var(--hero-grad)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), var(--shadow-lift)',
              }}
            >
              <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
                <motion.circle
                  cx="20"
                  cy="22"
                  r="7"
                  fill="var(--hero-glow)"
                  initial={{ cy: 27, opacity: 0 }}
                  animate={{ cy: 21, opacity: 1 }}
                  transition={{ duration: 0.54, ease: easeSilk }}
                />
                <motion.path
                  d="M7 26 H33"
                  stroke="#fff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.48, ease: easeSilk }}
                />
                <motion.path
                  d="M12 31 H28"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.52, delay: 0.08, ease: easeSilk }}
                />
              </svg>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
