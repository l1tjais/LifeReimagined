import { AnimatePresence, motion, useReducedMotion, useReducedMotionConfig } from 'framer-motion';
import { useEffect, useState } from 'react';
import { easeSilk } from '../../ui/motion';
import { greeting } from '../../lib/date';

/**
 * The opening moment, shown once when the app starts (for people who are set up).
 * About two seconds: the sun rises, three rings fill around it, a soft beat,
 * a hello, then it lifts away onto Today. A tap skips it.
 * It never shows under reduced motion, and it gets out of the way at once
 * when the pause opened the app.
 */
const HOLD_MS = 1650;

const RINGS = [
  { r: 66, color: 'var(--ring-outside)', delay: 0.38 },
  { r: 57, color: 'var(--ring-habits)', delay: 0.5 },
  { r: 48, color: 'var(--ring-money)', delay: 0.62 },
];
const RING_BOX = 148;

export function LaunchSplash({ name, skip = false }: { name?: string; skip?: boolean }) {
  const reducedOs = useReducedMotion();
  const reducedApp = useReducedMotionConfig();
  const reduced = Boolean(reducedOs || reducedApp);
  const [visible, setVisible] = useState(!reduced);

  useEffect(() => {
    if (reduced) {
      setVisible(false);
      return;
    }
    const t = window.setTimeout(() => setVisible(false), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [reduced]);

  // The pause always comes first: drop the opener with no exit animation.
  if (reduced || skip) return null;

  const hello = `${greeting()}${name ? `, ${name}` : ''}`;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="daily-splash"
          role="presentation"
          onClick={() => setVisible(false)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.5, ease: easeSilk } }}
          style={{
            position: 'fixed', inset: 0, zIndex: 110,
            background: 'var(--bg)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: 26,
          }}
        >
          <motion.div
            initial={{ scale: 0.84, opacity: 0 }}
            animate={{ scale: [0.84, 1, 1, 1.045, 1], opacity: 1 }}
            exit={{ scale: 1.1, opacity: 0, transition: { duration: 0.42, ease: easeSilk } }}
            transition={{
              scale: { duration: 1.5, times: [0, 0.36, 0.8, 0.9, 1], ease: easeSilk },
              opacity: { duration: 0.4, ease: easeSilk },
            }}
            style={{ position: 'relative', width: RING_BOX, height: RING_BOX, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {/* Three nested rings that fill around the sun */}
            <svg
              aria-hidden
              width={RING_BOX}
              height={RING_BOX}
              viewBox={`0 0 ${RING_BOX} ${RING_BOX}`}
              style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}
            >
              {RINGS.map((ring) => (
                <g key={ring.r}>
                  <motion.circle
                    cx={RING_BOX / 2} cy={RING_BOX / 2} r={ring.r}
                    fill="none" stroke={ring.color} strokeWidth={6} strokeOpacity={0.14}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.4, delay: ring.delay - 0.2 }}
                  />
                  <motion.circle
                    cx={RING_BOX / 2} cy={RING_BOX / 2} r={ring.r}
                    fill="none" stroke={ring.color} strokeWidth={6} strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{
                      pathLength: { duration: 0.82, delay: ring.delay, ease: [0.45, 0, 0.2, 1] },
                      opacity: { duration: 0.12, delay: ring.delay },
                    }}
                  />
                </g>
              ))}
            </svg>

            {/* A soft halo that breathes out once the rings close */}
            <motion.span
              aria-hidden
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: [0.9, 0.9, 1.35], opacity: [0, 0.38, 0] }}
              transition={{ duration: 0.75, delay: 1.12, times: [0, 0.1, 1], ease: easeSilk }}
              style={{
                position: 'absolute', width: RING_BOX - 6, height: RING_BOX - 6, borderRadius: '50%',
                border: '1.5px solid var(--accent)',
              }}
            />

            <div
              style={{
                width: 72, height: 72, borderRadius: 'var(--r-lg)',
                background: 'var(--hero-grad)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), var(--shadow-lift)',
              }}
            >
              <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
                <motion.circle
                  cx="20" cy="22" r="7"
                  fill="#f2d9ae"
                  initial={{ cy: 30, opacity: 0 }}
                  animate={{ cy: 19.5, opacity: 1 }}
                  transition={{ duration: 0.9, delay: 0.12, ease: easeSilk }}
                />
                <motion.path
                  d="M7 26 H33"
                  stroke="#fff" strokeWidth="2.2" strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.6, delay: 0.28, ease: easeSilk }}
                />
                <motion.path
                  d="M12 31 H28"
                  stroke="rgba(255,255,255,0.45)" strokeWidth="1.6" strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.6, delay: 0.4, ease: easeSilk }}
                />
              </svg>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.3, ease: easeSilk } }}
            transition={{ duration: 0.6, delay: 0.72, ease: easeSilk }}
            style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text)' }}
          >
            {hello}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
