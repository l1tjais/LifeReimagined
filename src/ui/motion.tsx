import { motion } from 'framer-motion';
import type { ReactNode, CSSProperties } from 'react';
import { isAndroidNative } from '../lib/native';

export const easeSilk = [0.22, 1, 0.36, 1] as const;

export const springControl = { type: 'spring', stiffness: 440, damping: 32, mass: 0.7 } as const;
export const springSnappy = { type: 'spring', stiffness: 240, damping: 28, mass: 0.9 } as const;
export const springSoft = { type: 'spring', stiffness: 155, damping: 24, mass: 1 } as const;
export const springGentle = { type: 'spring', stiffness: 115, damping: 22, mass: 1.05 } as const;
/** For things you press: in fast, back out with a tiny bounce. */
export const springPress = { type: 'spring', stiffness: 620, damping: 24, mass: 0.6 } as const;
export const springBouncy = { type: 'spring', stiffness: 250, damping: 20, mass: 0.9 } as const;

const isMobileLike = (): boolean => {
  if (typeof window === 'undefined') return false;
  return isAndroidNative() || Boolean(window.matchMedia?.('(pointer: coarse)').matches);
};

export const staggerParent = {
  hidden: {},
  show: { transition: { staggerChildren: 0.022, delayChildren: 0 } },
};

export const staggerChild = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: easeSilk },
  },
};

export function Stagger({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  if (isMobileLike()) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <motion.div
      className={className}
      style={style}
      initial="hidden"
      animate="show"
      variants={staggerParent}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  if (isMobileLike()) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <motion.div className={className} style={style} variants={staggerChild}>
      {children}
    </motion.div>
  );
}
