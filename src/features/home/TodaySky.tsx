import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { fmtMinute } from '../../lib/dayplan';
import { daySpan, leftLabel, skyAt, sunToday } from './sky';
import type { SkyPhase } from './sky';
import './sky.css';

/** The time now, refreshed every minute (and when the app comes back to the front). */
export function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 60_000);
    const onVis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return now;
}

const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** The sky phase right now, for things that want to match it (like the "all done" picture). */
export function useSkyPhase(): SkyPhase {
  const { data } = useStore();
  const now = useMinuteNow();
  const sun = sunToday(data, now);
  return skyAt(minuteOf(now), sun.sunrise, sun.sunset).phase;
}

/**
 * Wraps Today. When "Today follows the sky" is on, it paints a soft sky above the
 * header and hands the sky's colors to the big tile's glow. Children are passed
 * through untouched, so the minute tick here never redraws the cards.
 */
export function SkyScope({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const { data } = useStore();
  const now = useMinuteNow();
  const on = data.settings.look?.sky ?? true;
  if (!on) return <div style={style}>{children}</div>;
  const sun = sunToday(data, now);
  const sky = skyAt(minuteOf(now), sun.sunrise, sun.sunset);
  const vars = {
    '--sky-wash': sky.wash,
    '--sky-wash2': sky.wash2,
    '--sky-glow': sky.glow,
    '--sun-x': sky.sunX.toFixed(3),
    '--sun-y': sky.sunY.toFixed(3),
  } as CSSProperties;
  return (
    <div className="lr-sky-scope" data-sky={sky.phase} style={{ ...style, ...vars }}>
      <div aria-hidden className="lr-sky-wash" />
      {children}
    </div>
  );
}

/**
 * A slim line under the greeting: how much of your waking day has gone, from
 * when you wake to bedtime, with a small mark at your digital sunset.
 */
export function DayLine() {
  const { data } = useStore();
  const now = useMinuteNow();
  if (!(data.settings.look?.dayLine ?? true)) return null;
  const d = daySpan(data, now);
  const pct = Math.round(d.progress * 1000) / 10;
  const label = d.state === 'before'
    ? `Your day starts at ${fmtMinute(d.start)}`
    : d.state === 'after'
      ? 'Past bedtime. Rest well.'
      : leftLabel(d.leftMin ?? 0);
  return (
    <div
      className={`lr-dayline is-${d.state}`}
      role="img"
      aria-label={d.state === 'day' ? `${Math.round(d.progress * 100)}% of your day has gone, ${label}` : label}
      title={`Your day: ${fmtMinute(d.start)} to ${fmtMinute(d.end % 1440)}`}
    >
      <div className="lr-dayline-track">
        <div className="lr-dayline-fill" style={{ width: `${pct}%` }} />
        {d.sunsetAt !== null && (
          <span className="lr-dayline-tick" style={{ left: `${d.sunsetAt * 100}%` }} title={`Digital sunset ${data.settings.sunsetTime}`} />
        )}
        {d.state === 'day' && <span className="lr-dayline-now" style={{ left: `${pct}%` }} />}
      </div>
      <span className="lr-dayline-label num">{label}</span>
    </div>
  );
}

/** A small drawing of the sky: the sun on the hills by day, the moon at night. */
function SkyDrawing({ phase }: { phase: SkyPhase }) {
  const reduced = useReducedMotion();
  const night = phase === 'night' || phase === 'dusk';
  const low = phase === 'dawn' || phase === 'golden' || phase === 'dusk';
  const cy = night ? 22 : low ? 40 : 26;
  const fill = night ? '#c9d3ff' : phase === 'golden' ? '#ffad3b' : phase === 'dawn' ? '#ff9a7a' : '#ffbe4d';
  return (
    <svg className="lr-alldone-art" viewBox="0 0 120 64" width="120" height="64" aria-hidden="true">
      <motion.g
        initial={reduced ? false : { y: 8, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.26, 0.9, 0.3, 1] }}
      >
        <circle cx={night ? 84 : 60} cy={cy} r={night ? 9 : 12} fill={fill} opacity={0.95} />
        {night && <circle cx={88} cy={cy - 3} r={8} fill="var(--surface-solid)" />}
        {night && (
          <g fill="var(--text-muted)" opacity="0.5">
            <circle cx="30" cy="14" r="1.2" /><circle cx="48" cy="24" r="0.9" /><circle cx="104" cy="12" r="1" />
          </g>
        )}
      </motion.g>
      <path d="M0 50 Q 30 36 60 48 T 120 44 V64 H0 Z" fill="var(--surface-tint-strong)" />
      <path d="M0 56 Q 40 46 80 56 T 120 54 V64 H0 Z" fill="var(--surface-tint-strong)" />
    </svg>
  );
}

/** The calm "all done" moment when nothing is left on today's list. */
export function AllDone({ evening, action, compact }: { evening: boolean; action?: { label: string; onClick: () => void }; compact?: boolean }) {
  const phase = useSkyPhase();
  return (
    <motion.div
      className={`lr-alldone${compact ? ' is-compact' : ''}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <SkyDrawing phase={phase} />
      <p className="lr-alldone-title">All done for today</p>
      <p className="lr-alldone-body">
        {evening ? 'Nothing left to do. Let the evening be slow.' : 'Everything is ticked off. The rest of the day is yours.'}
      </p>
      {action && (
        <button type="button" className="press lr-alldone-action" onClick={action.onClick}>{action.label}</button>
      )}
    </motion.div>
  );
}
