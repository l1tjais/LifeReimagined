import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Icon } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { isPastSunset } from '../../lib/date';

/**
 * Evening wind-down guard. After the user's sunset time, if they open the app
 * (or are still in it), a calm full-screen asks what they came for — once per
 * evening — with a gentle default answer: nothing good happens here after dark.
 */
export function WindDownGuard({ sunset }: { sunset: string }) {
  const [show, setShow] = useState(false);
  // Which day the guard was dismissed on — lets it come back on the next evening
  // when the app stays open overnight.
  const [dismissedDay, setDismissedDay] = useState<string | null>(null);

  useEffect(() => {
    const check = () => {
      const now = new Date();
      // "00:00" means midnight (end of day) and an unset time means no guard —
      // neither should make the guard appear during the day.
      const afterSunset = isPastSunset(sunset, now);
      const day = now.toDateString();
      let stored = false;
      try { stored = sessionStorage.getItem(`lr-guard-dismissed-${day}`) === '1'; } catch { /* private mode */ }
      setShow(afterSunset && !stored && dismissedDay !== day);
    };
    check();
    const iv = setInterval(check, 30000);
    return () => clearInterval(iv);
  }, [sunset, dismissedDay]);

  const dismiss = (goodnight: boolean) => {
    const now = new Date();
    setDismissedDay(now.toDateString());
    try { sessionStorage.setItem(`lr-guard-dismissed-${now.toDateString()}`, '1'); } catch { /* private mode */ }
    setShow(false);
    if (goodnight) document.title = 'LifeReimagined — goodnight';
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          style={{
            position: 'fixed', inset: 0, zIndex: 90,
            background: 'rgba(16, 20, 30, 0.82)',
            backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16 }}
            transition={springSoft}
            style={{ textAlign: 'center', maxWidth: 400 }}
          >
            <motion.div
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ ...springSoft, delay: 0.15 }}
              style={{
                width: 72, height: 72, borderRadius: 'var(--r-lg)', margin: '0 auto 22px',
                background: 'rgba(231, 201, 165, 0.14)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Icon name="MoonStars" size={32} style={{ color: '#e7c9a5' }} />
            </motion.div>
            <h2 style={{ fontSize: 22, fontWeight: 500, color: '#fff', letterSpacing: '-0.02em' }}>
              It's past {sunset}.
            </h2>
            <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)', marginTop: 12, lineHeight: 1.65 }}>
              What did you come here for?<br />
              If it can wait until morning — and it almost always can —<br />the day is already won.
            </p>
            <div style={{ display: 'flex', gap: 12, marginTop: 28, justifyContent: 'center' }}>
              <button
                onClick={() => dismiss(true)}
                className="press"
                style={{
                  background: '#e7c9a5', color: '#252e3d', borderRadius: 'var(--r-pill)',
                  padding: '11px 24px', fontSize: 14, fontWeight: 500,
                }}
              >
                Goodnight
              </button>
              <button
                onClick={() => dismiss(false)}
                className="press"
                style={{
                  background: 'transparent', color: 'rgba(255,255,255,0.7)',
                  borderRadius: 'var(--r-pill)', padding: '11px 24px', fontSize: 14,
                  border: '1px solid rgba(255,255,255,0.25)',
                }}
              >
                I really need something
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
