// A list row you swipe left to delete, so rows don't need a trash icon each.
// A hidden Delete button keeps it reachable from a keyboard or screen reader.
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';
import { Icon } from './bits';
import { hapticTap } from '../lib/native';

const THRESHOLD = 96;

export function SwipeToDelete({ label, onDelete, children, style }: {
  label: string;
  onDelete: () => void;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const x = useMotionValue(0);
  const reduce = useReducedMotion();
  const underOpacity = useTransform(x, [-THRESHOLD, -24, 0], [1, 0.5, 0]);
  return (
    <div className="lr-swipe" style={style}>
      <motion.div className="lr-swipe-under" style={{ opacity: underOpacity }} aria-hidden>
        <Icon name="Trash" size={15} /> Delete
      </motion.div>
      <motion.div
        className="lr-swipe-row"
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.9, right: 0.05 }}
        style={{ x }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -THRESHOLD || info.velocity.x < -700) {
            hapticTap();
            if (reduce) { onDelete(); return; }
            animate(x, -480, { duration: 0.16 }).then(onDelete);
          }
        }}
      >
        {children}
        <button type="button" className="sr-only" onClick={onDelete}>Delete {label}</button>
      </motion.div>
    </div>
  );
}
