// The little burst when a ring closes: soft sparks fly out from the ring in waves,
// one wave on each note of the bell (CUES in sound.ts), so you see the sound.
// Drawn inside the ring's own SVG; it plays once and leaves nothing behind.
import { motion } from 'framer-motion';
import { CUES } from '../lib/sound';

export function RingBurst({ cx, radius, stroke, colors, big = false }: {
  cx: number; radius: number; stroke: number; colors: string[]; big?: boolean;
}) {
  const beats = big ? CUES.win : CUES.ring;
  const perWave = big ? 9 : 5;
  const sparks: { a: number; d: number; c: string; s: number; delay: number; far: number }[] = [];
  beats.forEach((at, w) => {
    const last = w === beats.length - 1;
    const n = big && last ? 18 : perWave;
    for (let i = 0; i < n; i++) {
      // Each wave is turned a little, so the sparks fill the circle instead of repeating.
      const a = ((i + w * 0.37) / n) * Math.PI * 2;
      sparks.push({
        a,
        d: radius + stroke * 0.6,
        c: colors[(i + w) % colors.length],
        s: Math.max(1.6, stroke * (big && last ? 0.24 : 0.2)),
        delay: at,
        far: stroke * (big ? (last ? 3.4 : 2.2) : 1.5 + (i % 2) * 0.5),
      });
    }
  });
  return (
    <g pointerEvents="none">
      {sparks.map((p, i) => {
        const x0 = cx + Math.cos(p.a) * p.d;
        const y0 = cx + Math.sin(p.a) * p.d;
        const x1 = cx + Math.cos(p.a) * (p.d + p.far);
        const y1 = cx + Math.sin(p.a) * (p.d + p.far);
        return (
          <motion.circle
            key={i}
            style={{ fill: p.c }}
            initial={{ cx: x0, cy: y0, r: 0, opacity: 0 }}
            animate={{ cx: x1, cy: y1, r: [0, p.s, p.s * 0.4], opacity: [0, 1, 0] }}
            transition={{ duration: big ? 0.8 : 0.6, delay: p.delay, ease: [0.2, 0.8, 0.3, 1] }}
          />
        );
      })}
    </g>
  );
}
