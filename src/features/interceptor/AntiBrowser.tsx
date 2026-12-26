import { AnimatePresence, motion } from 'framer-motion';

import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { pausesToday, pausesLast7 } from '../../lib/selectors';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { Icon } from '../../ui/bits';
import { springSoft, springBouncy } from '../../ui/motion';
import { isAndroidNative } from '../../lib/native';

/**
 * The Anti-Browser Interceptor.
 *
 * A quiet circuit-breaker between you and the feed. When a distraction URL
 * is opened (electron shell / window.open), or you tap a distraction chip,
 * the app doesn't block — it just makes you *notice*. A full-screen pause:
 * one breath, shown honestly ("You've paused here 3× today"), then a clear
 * choice: go back to your life, or continue with eyes open.
 *
 * Every intercept is logged as a PauseEntry — the number feeds the Living
 * Context dashboard ("3 wins over the feed today").
 */

const BREATH_SECONDS = 5; // the friction lock: 5 deliberate seconds before "continue" exists

// The real window.open, captured once before useInterceptor patches it, so
// "Continue, eyes open" can actually open the site after the pause.
const nativeOpen: typeof window.open | null =
  typeof window !== 'undefined' ? window.open.bind(window) : null;

type LrShell = { openExternal?: (url: string) => void };

// Desktop (electron) build: the main process denies every new window, so the
// only way to honour "continue" is to hand the URL to the system browser.
/** Opens a caught link after all, outside this app ("Continue, eyes open"). */
export function openLinkAnyway(target: string): void {
  if (!target || target === 'demo') return;
  const href = target.startsWith('http') ? target : `https://${target}`;
  try {
    if (!openExternally(href)) nativeOpen?.(href, '_blank', 'noopener');
  } catch { /* popup blocked */ }
}

export function linkHost(url: string): string {
  return shortHost(url);
}

function openExternally(url: string): boolean {
  const shell = (window as unknown as { lrShell?: LrShell }).lrShell;
  if (shell?.openExternal) {
    shell.openExternal(url);
    return true;
  }
  return false;
}

export function Interceptor({ target, onClose }: { target: string; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [breath, setBreath] = useState(BREATH_SECONDS);
  const loggedRef = useRef(false);

  const todayCount = pausesToday(data);
  const weekCount = pausesLast7(data);

  // Log the pause once per intercept — this is the win the dashboard counts.
  useEffect(() => {
    if (loggedRef.current) return;
    loggedRef.current = true;
    update((d) => { d.pauses.push({ id: uid(), date: todayISO(), kind: 'intercept' }); });
  }, [update]);

  // Breathe first, then the "continue" choice appears.
  useEffect(() => {
    if (breath <= 0) return;
    const t = setTimeout(() => setBreath((b) => b - 1), 1000);
    return () => clearTimeout(t);
  }, [breath]);

  const proceed = () => {
    // Desktop/electron actually opens the URL (eyes open); web/mobile just closes.
    if (target && target !== 'demo') {
      const href = target.startsWith('http') ? target : `https://${target}`;
      try {
        // In electron the main process owns external links; elsewhere use the
        // *unpatched* window.open so we don't intercept ourselves again.
        if (!openExternally(href)) nativeOpen?.(href, '_blank', 'noopener');
      } catch { /* popup blocked */ }
    } else {
      toast(`${todayCount} pause${todayCount === 1 ? '' : 's'} today — each one is a win`);
    }
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        key="interceptor"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        style={{
          position: 'fixed', inset: 0, zIndex: 95,
          background: 'var(--hero-grad)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        }}
      >
        {/* Breathing halo — the pause is physical, not just visual */}
        <motion.div
          aria-hidden
          animate={{ scale: [1, 1.14, 1], opacity: [0.25, 0.45, 0.25] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute', width: 420, height: 420, borderRadius: '50%',
            background: 'radial-gradient(circle, var(--hero-glow), transparent 65%)',
            filter: 'blur(8px)',
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 22, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -14 }}
          transition={{ ...springSoft, delay: 0.08 }}
          style={{ position: 'relative', textAlign: 'center', maxWidth: 430 }}
        >
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ ...springBouncy, delay: 0.2 }}
            style={{
              width: 76, height: 76, borderRadius: 28, margin: '0 auto 24px',
              background: 'rgba(231, 201, 165, 0.14)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Icon name="Shield" size={34} style={{ color: '#e7c9a5' }} />
          </motion.div>

          <p style={{ fontSize: 12, color: 'var(--text-on-dark-secondary)', textTransform: 'uppercase', letterSpacing: '0.14em' }}>
            {breath > 0 ? 'friction lock — 5 seconds' : 'lock released'}
          </p>
          <h2 style={{ fontSize: 24, fontWeight: 500, color: '#fff', letterSpacing: '-0.02em', marginTop: 10, lineHeight: 1.3 }}>
            {target && target !== 'demo' ? (
              <>You were heading to<br /><span style={{ color: 'var(--hero-glow)' }}>{shortHost(target)}</span></>
            ) : (
              <>The feed can wait.</>
            )}
          </h2>
          <p style={{ fontSize: 14.5, color: 'var(--text-on-dark-secondary)', marginTop: 14, lineHeight: 1.65 }}>
            {todayCount > 1
              ? `That's ${todayCount} pauses here today. The tab will still exist in ten minutes.`
              : 'It will still be there after one slow breath. It always is.'}
          </p>
          {weekCount >= 10 && (
            <p style={{ fontSize: 12.5, color: 'var(--text-on-dark-secondary)', marginTop: 8, opacity: 0.85 }}>
              {weekCount} intercepts this week — you're catching yourself. That's the skill.
            </p>
          )}

          <div style={{ display: 'flex', gap: 12, marginTop: 32, justifyContent: 'center' }}>
            <button
              onClick={onClose}
              className="press"
              style={{
                background: '#e7c9a5', color: '#252e3d', borderRadius: 'var(--r-pill)',
                padding: '11px 26px', fontSize: 14, fontWeight: 500,
              }}
            >
              Back to my life
            </button>
            {breath <= 0 ? (
              <motion.button
                onClick={proceed}
                className="press"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4 }}
                style={{
                  background: 'transparent', color: 'rgba(255,255,255,0.7)',
                  borderRadius: 'var(--r-pill)', padding: '11px 24px', fontSize: 14,
                  border: '1px solid rgba(255,255,255,0.25)',
                }}
              >
                Continue, eyes open
              </motion.button>
            ) : (
              <motion.span
                key={breath}
                initial={{ scale: 1.35, opacity: 0.9 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.9, ease: 'easeOut' }}
                className="num"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.75)', fontSize: 15, padding: '0 12px', minWidth: 30 }}
              >
                {breath}
              </motion.span>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function shortHost(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return url.slice(0, 40);
  }
}

/**
 * Hook that arms the interceptor. In the desktop build the electron shell
 * forwards window.open attempts here; anywhere else the "Test intercept"
 * button in Settings triggers it with the demo target.
 *
 * The overlay target lives on a window-level event bus so every hook instance
 * (App's and Settings') drives the SAME app-wide overlay instead of private
 * copies that never meet.
 */
export function useInterceptor(opts?: { patch?: boolean }) {
  // Only one instance (the app-wide one in App) should patch window.open;
  // other consumers (Settings) just share the overlay via the event bus.
  const patch = opts?.patch !== false;
  const { data } = useStore();
  const [target, setTarget] = useState<string | null>(null);

  const intercept = (url: string) => window.dispatchEvent(new CustomEvent('lr:intercept-open', { detail: url }));
  const close = () => window.dispatchEvent(new CustomEvent('lr:intercept-close'));

  // Listen on the bus (all instances stay in sync; App's instance renders the overlay)
  useEffect(() => {
    const open = (e: Event) => setTarget((e as CustomEvent<string>).detail ?? 'demo');
    const closeH = () => setTarget(null);
    window.addEventListener('lr:intercept-open', open as EventListener);
    window.addEventListener('lr:intercept-close', closeH);
    return () => {
      window.removeEventListener('lr:intercept-open', open as EventListener);
      window.removeEventListener('lr:intercept-close', closeH);
    };
  }, []);

  // Desktop (electron) shell: window.open / new-window attempts are denied in
  // the main process and forwarded here through the preload bridge. In the web
  // build this is simply absent, so the hook no-ops.
  useEffect(() => {
    type Shell = { onOpenUrl?: (cb: (url: string) => void) => void };
    const shell = (window as unknown as { lrShell?: Shell }).lrShell;
    shell?.onOpenUrl?.((url) => intercept(url));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Catch window.open / target=_blank attempts headed for distraction sites.
  // The sites list is read through a ref so the patch is only installed once
  // per mount (a fresh array identity arrives on every store update, and
  // re-patching then would stack stale window.open wrappers).
  const sitesRef = useRef(data.settings.distractionSites);
  sitesRef.current = data.settings.distractionSites;
  // On the phone, links follow "The pause" switch, so there's one place for both.
  const enabled = isAndroidNative() ? Boolean(data.settings.appPause?.enabled) : data.settings.interceptorEnabled;

  useEffect(() => {
    if (!enabled || !patch) return;
    const watched = (url: string) => {
      const host = shortHost(url);
      return sitesRef.current.some((s) => host === s.name || host.endsWith(`.${s.name}`));
    };

    const h = (e: Event) => {
      const url = (e as CustomEvent<string>).detail ?? '';
      if (watched(url)) {
        e.preventDefault();
        intercept(url);
      }
    };
    window.addEventListener('lr:open-url', h as EventListener);

    // Patch window.open so the pause happens *before* the browser navigates —
    // this is what makes it an interceptor rather than a reminder.
    const origOpen = window.open;
    const patched = (url?: string | URL, ...rest: unknown[]) => {
      const href = String(url ?? '');
      if (href && watched(href)) {
        intercept(href);
        return null; // never actually open
      }
      return origOpen.call(window, url, ...(rest as []));
    };
    window.open = patched as typeof window.open;

    return () => {
      window.removeEventListener('lr:open-url', h as EventListener);
      // Only restore if nothing was installed on top of us.
      if (window.open === patched) window.open = origOpen;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, patch]);

  return { target, intercept, close };
}
