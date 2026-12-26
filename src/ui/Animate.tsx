import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import NumberFlow, { type Format } from '@number-flow/react';
import confetti from 'canvas-confetti';
import { useEffect, useState } from 'react';
import type { ReactNode, CSSProperties } from 'react';
import { springSoft } from './motion';

// ==================== AnimatedNumber — silky rolling digits ====================
export function AnimatedNumber({
  value, format, currency, decimals, className, style,
}: {
  value: number;
  format?: (v: number) => string;
  currency?: string;
  decimals?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const reduced = useReducedMotion();

  // Preferred path: @number-flow/react (real digit wheel transitions)
  if (currency || !format) {
    const nfFormat: Format = currency
      ? {
          style: 'currency',
          currency,
          maximumFractionDigits: decimals ?? (Math.abs(Math.round(value * 100)) % 100 === 0 ? 0 : 2),
        }
      : {
          maximumFractionDigits: decimals ?? 0,
        };
    return (
      <NumberFlow
        value={value}
        format={nfFormat}
        className={className}
        style={style}
        respectMotionPreference
        spinTiming={{ duration: 680, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        transformTiming={{ duration: 680, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      />
    );
  }

  // Backward-compatible path for custom formatters
  return (
    <SpringFormattedNumber
      value={value}
      format={format}
      reduced={Boolean(reduced)}
      className={className}
      style={style}
    />
  );
}

function SpringFormattedNumber({
  value, format, reduced, className, style,
}: {
  value: number;
  format: (v: number) => string;
  reduced: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const mv = useMotionValue(value);
  const spring = useSpring(mv, { stiffness: 75, damping: 22 });
  const [display, setDisplay] = useState<string>(() => format(value));

  useEffect(() => {
    if (reduced) {
      mv.set(value);
      setDisplay(format(value));
      return;
    }
    mv.set(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, mv, reduced]);

  useEffect(() => {
    if (reduced) return;
    const un = spring.on('change', (v) => {
      setDisplay(format(v));
    });
    return un;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spring, format, reduced]);

  return (
    <span className={className} style={style}>
      {reduced ? format(value) : display}
    </span>
  );
}

// ==================== TiltCard — subtle 3D tilt following the pointer ====================
export function TiltCard({
  children, className, style, max = 3.5,
}: {
  children: ReactNode; className?: string; style?: CSSProperties; max?: number;
}) {
  const reduced = useReducedMotion();
  const [coarse] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches,
  );
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [max, -max]), { stiffness: 180, damping: 24 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-max, max]), { stiffness: 180, damping: 24 });

  if (reduced || coarse) {
    return <div className={className} style={style}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      style={{
        ...style,
        rotateX: rx,
        rotateY: ry,
        transformPerspective: 900,
        transformStyle: 'preserve-3d',
      }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width - 0.5);
        y.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

// ==================== SpotlightCard — subtle pointer-following glass sheen ====================
export function SpotlightCard({
  children, className, style, radius = 180,
}: {
  children: ReactNode; className?: string; style?: CSSProperties; radius?: number;
}) {
  const reduced = useReducedMotion();
  const [coarse] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches,
  );
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({ x: 50, y: 50, active: false });

  if (reduced || coarse) {
    return <div className={className} style={style}>{children}</div>;
  }

  return (
    <div
      className={className}
      style={{ position: 'relative', overflow: 'hidden', ...style }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPos({ x: e.clientX - r.left, y: e.clientY - r.top, active: true });
      }}
      onPointerLeave={() => setPos((p) => ({ ...p, active: false }))}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: pos.active ? 1 : 0,
          transition: 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          background: `radial-gradient(${radius}px circle at ${pos.x}px ${pos.y}px, var(--accent-soft), transparent 72%)`,
        }}
      />
      <div style={{ position: 'relative', zIndex: 1, height: '100%' }}>
        {children}
      </div>
    </div>
  );
}

// ==================== Celebration — calm canvas-confetti burst ====================
let confettiResetTimer: number | null = null;

export function Celebration({ trigger }: { trigger: number }) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || trigger <= 0) return;
    if (confettiResetTimer !== null) {
      window.clearTimeout(confettiResetTimer);
      confettiResetTimer = null;
    }
    const cs = getComputedStyle(document.documentElement);
    const pick = (v: string, fb: string) => {
      const val = cs.getPropertyValue(v).trim();
      return /^#[0-9a-f]{3,8}$/i.test(val) ? val : fb;
    };
    const colors = [
      pick('--accent', '#6a8dcc'),
      pick('--sand', '#d6ad83'),
      pick('--good', '#6cb892'),
      '#f4d9b5',
      '#9bb3ff',
    ];
    const p = confetti({
      particleCount: 42,
      spread: 68,
      startVelocity: 26,
      gravity: 1.05,
      decay: 0.92,
      ticks: 95,
      scalar: 0.85,
      origin: { x: 0.5, y: 0.44 },
      colors,
      disableForReducedMotion: true,
    });
    void p?.finally(() => {
      try { confetti.reset(); } catch { /* ignore */ }
    });
    confettiResetTimer = window.setTimeout(() => {
      confettiResetTimer = null;
      try { confetti.reset(); } catch { /* ignore */ }
    }, 2200);

    return () => {
      if (confettiResetTimer !== null) {
        window.clearTimeout(confettiResetTimer);
        confettiResetTimer = null;
      }
      try { confetti.reset(); } catch { /* ignore */ }
    };
  }, [trigger, reduced]);

  return null;
}

// ==================== Shimmer — a slow light sweep across a hero card ====================
export function Shimmer({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const reduced = useReducedMotion();
  return (
    <div className={className} style={{ position: 'relative', overflow: 'hidden', ...style }}>
      {!reduced && (
        <motion.div
          aria-hidden
          initial={{ x: '-120%' }}
          animate={{ x: '160%' }}
          transition={{ duration: 3.2, repeat: Infinity, repeatDelay: 6.5, ease: 'easeInOut' }}
          style={{
            position: 'absolute', top: 0, bottom: 0, width: '40%',
            background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0) 100%)',
            willChange: 'transform',
            pointerEvents: 'none',
          }}
        />
      )}
      {children}
    </div>
  );
}
export { springSoft };
