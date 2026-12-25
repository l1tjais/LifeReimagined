import { motion } from 'framer-motion';
import type { ReactNode, CSSProperties } from 'react';

export const easeSilk = [0.22, 1, 0.36, 1] as const;

export const springSnappy = { type: 'spring', stiffness: 240, damping: 28, mass: 0.9 } as const;
export const springSoft = { type: 'spring', stiffness: 155, damping: 24, mass: 1 } as const;
export const springGentle = { type: 'spring', stiffness: 115, damping: 22, mass: 1.05 } as const;
export const springBouncy = { type: 'spring', stiffness: 250, damping: 20, mass: 0.9 } as const;

export const staggerParent = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

export const staggerChild = {
  hidden: { opacity: 0, y: 14, scale: 0.988, filter: 'blur(4px)' },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: { duration: 0.46, ease: easeSilk },
  },
};

export function Stagger({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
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
  return (
    <motion.div className={className} style={style} variants={staggerChild}>
      {children}
    </motion.div>
  );
}
