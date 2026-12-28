import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { useStore } from '../../lib/store';
import { Card, Chip, Icon } from '../../ui/bits';
import { hoursAndMinutes, perDayLine, timeBack } from './timeBack';

/** Hours a day as "4.5h". */
const perDay = (h: number) => `${(Math.round(h * 10) / 10).toFixed(1)}h`;

// ==================== Time you got back ====================
// How much less went to screens this week, and what filled it instead.
// `compact` is the Today version: the number, one line and the top three things.
export function TimeBackCard({ compact = false }: { compact?: boolean }) {
  const { data } = useStore();
  const reduced = !!useReducedMotion();
  const tb = useMemo(
    () => timeBack(data),
    [data.screenLogs, data.baseline, data.outdoor, data.places, data.outings, data.people, data.focusSessions, data.appPauses, data.checks, data.books, data.settings.features],
  );

  const weekWord = tb.week === 'this' ? 'this week' : 'last week';
  const thenWord = tb.ref === 'start' ? 'when you started' : tb.week === 'this' ? 'last week' : 'the week before';
  const got = tb.minutes !== null && tb.minutes >= 10;
  const more = tb.minutes !== null && tb.minutes <= -10;
  const same = tb.minutes !== null && !got && !more;
  const items = tb.instead.slice(0, compact ? 3 : 6);
  const line = perDayLine(tb);

  const grow = (h: number) => {
    const max = Math.max(tb.avg ?? 0, tb.refAvg ?? 0, 1);
    return `${Math.max(4, Math.round((h / max) * 100))}%`;
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Time you got back</p>
        <Chip tone={got ? 'good' : 'neutral'}>{tb.week === 'this' ? 'This week so far' : 'Last week'}</Chip>
      </div>

      {tb.minutes === null ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          {tb.days === 0
            ? 'Once your screen time is in for a few days, this shows how much time you got back compared with the week before.'
            : 'This shows how much time you got back once there’s a week before to compare with. Next week it’s ready.'}
        </p>
      ) : (
        <>
          <motion.div
            key={tb.minutes}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}
          >
            {!same && (
              <span className="num" style={{ fontSize: 30, fontWeight: 500, color: got ? 'var(--good)' : 'var(--text-secondary)' }}>
                {hoursAndMinutes(tb.minutes)}
              </span>
            )}
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {got && `less on screens than ${thenWord}`}
              {more && `more on screens than ${thenWord}`}
              {same && `About the same screen time as ${thenWord}.`}
            </span>
          </motion.div>

          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
            {got && line}
            {more && 'Some weeks are like that. What you did still counts.'}
            {same && 'Steady is fine. Look at what you did with it.'}
          </p>

          {!compact && tb.avg !== null && tb.refAvg !== null && (
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', alignItems: 'center', gap: '8px 10px', marginTop: 14, fontSize: 12 }}>
              <span style={{ color: 'var(--text-muted)' }}>{tb.ref === 'start' ? 'When you started' : tb.week === 'this' ? 'Last week' : 'Week before'}</span>
              <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint)' }}>
                <motion.div
                  initial={reduced ? false : { width: 0 }} animate={{ width: grow(tb.refAvg) }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  style={{ height: '100%', borderRadius: 'var(--r-pill)', background: 'var(--sand)' }}
                />
              </div>
              <span className="num" style={{ color: 'var(--text-secondary)' }}>{perDay(tb.refAvg)} a day</span>
              <span style={{ color: 'var(--text-muted)' }}>{tb.week === 'this' ? 'This week' : 'Last week'}</span>
              <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint)' }}>
                <motion.div
                  initial={reduced ? false : { width: 0 }} animate={{ width: grow(tb.avg) }} transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                  style={{ height: '100%', borderRadius: 'var(--r-pill)', background: got ? 'var(--good)' : 'var(--accent)' }}
                />
              </div>
              <span className="num" style={{ color: 'var(--text-secondary)' }}>{perDay(tb.avg)} a day</span>
            </div>
          )}
        </>
      )}

      <div style={{ marginTop: 16 }}>
        <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
          What you did instead
        </p>
        {items.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {items.map((it, i) => (
              <motion.div
                key={it.key}
                initial={reduced ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: reduced ? 0 : 0.05 * i }}
                style={{ display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <span style={{ width: 28, height: 28, borderRadius: 9, background: 'var(--good-soft)', color: 'var(--good)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <Icon name={it.icon} size={15} />
                </span>
                <span style={{ fontSize: 14, lineHeight: 1.3 }}>
                  {it.text}
                  {it.detail && !compact && <span style={{ color: 'var(--text-muted)' }}> · {it.detail}</span>}
                </span>
              </motion.div>
            ))}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Nothing logged {weekWord} yet. A walk, a visit or a chapter of a book all show up here.
          </p>
        )}
      </div>
    </Card>
  );
}
