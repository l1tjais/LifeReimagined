import { useMemo } from 'react';
import {
  Bar,
  ComposedChart,
  Line,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { useStore } from '../../lib/store';
import { lastNDays, weekdayShort } from '../../lib/date';
import { Card } from '../../ui/bits';
import { ScrubLine, scrubDay, useScrub } from '../../ui/Scrub';

interface GlanceDatum {
  date: string;
  label: string;
  outdoor: number;
  outdoorNorm: number;
  energy: number | null;
  energyNorm: number | null;
  screen: number | null;
  screenNorm: number | null;
}

/** One day of the week, in words, for the line under the chart. */
function dayInWords(d: GlanceDatum): string {
  const bits = [d.outdoor ? `${d.outdoor} min outside` : 'no time outside'];
  if (d.energy !== null) bits.push(`energy ${Math.round(d.energy * 10) / 10}`);
  if (d.screen !== null) bits.push(`${Math.round(d.screen * 10) / 10}h on screens`);
  return `${scrubDay(d.date)}: ${bits.join(' · ')}`;
}

// Chart margins, kept in one place so the finger lines up with the days.
const SIDE = 8;

/**
 * Compact 7-day multi-metric view powered by Recharts combining
 * Outdoor minutes (bars), average Energy 1–5 (accent line), and Screen hours (sand dashed line).
 */
export function WeekGlanceCard() {
  const { data } = useStore();

  const { days, hasAny } = useMemo(() => {
    const raw = lastNDays(7).map((date) => {
      const outdoor = data.outdoor.filter((o) => o.date === date).reduce((s, o) => s + o.minutes, 0);
      const en = data.energy.filter((e) => e.date === date);
      const energy = en.length ? en.reduce((s, e) => s + e.level, 0) / en.length : null;
      const screen = data.screenLogs.find((s) => s.date === date)?.hours ?? null;
      return { date, label: weekdayShort(date), outdoor, energy, screen };
    });
    const maxOut = Math.max(data.settings.outdoorGoalMin || 20, ...raw.map((r) => r.outdoor), 20);
    const normalized: GlanceDatum[] = raw.map((r) => ({
      ...r,
      outdoorNorm: Math.round((r.outdoor / maxOut) * 100),
      energyNorm: r.energy !== null ? Math.round(((r.energy - 1) / 4) * 100) : null,
      screenNorm: r.screen !== null ? Math.round(Math.min(1, r.screen / 12) * 100) : null,
    }));
    const any = raw.some((r) => r.outdoor > 0 || r.energy !== null || r.screen !== null);
    return { days: normalized, hasAny: any };
  }, [data.outdoor, data.energy, data.screenLogs, data.settings.outdoorGoalMin]);
  const scrub = useScrub({ count: days.length });
  const picked = scrub.active !== null ? days[scrub.active] : null;
  const outWeek = days.reduce((n, d) => n + d.outdoor, 0);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Week at a glance</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 3, background: 'var(--good-soft)', border: '1px solid var(--good)' }} /> Outside
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 2, borderRadius: 9, background: 'var(--accent)' }} /> Energy
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 2, borderRadius: 9, background: 'var(--sand)' }} /> Screens
          </span>
        </div>
      </div>

      {!hasAny ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '14px 0 6px' }}>
          Log a walk, energy check-in, or screen hours and your last 7 days will come together here.
        </p>
      ) : (
        <>
        <div style={{ width: '100%', height: 150, position: 'relative' }}>
          {/* The day under the finger gets a soft band behind it */}
          {scrub.active !== null && (
            <div aria-hidden style={{
              position: 'absolute', top: 4, bottom: 0, borderRadius: 8, background: 'var(--surface-tint)',
              left: `calc(${SIDE}px + (100% - ${SIDE * 2}px) * ${scrub.active / days.length})`,
              width: `calc((100% - ${SIDE * 2}px) / ${days.length})`,
              transition: 'left 90ms ease-out',
            }} />
          )}
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={days} margin={{ top: 10, right: SIDE, left: SIDE, bottom: 0 }}>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              />
              <YAxis hide domain={[0, 108]} />
              <Bar
                dataKey="outdoorNorm"
                barSize={26}
                radius={[7, 7, 4, 4]}
                fill="var(--good-soft)"
                stroke="var(--good)"
                strokeWidth={1}
                strokeOpacity={0.35}
              />
              <Line
                type="monotone"
                dataKey="screenNorm"
                connectNulls
                stroke="var(--sand)"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: 'var(--sand)', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: 'var(--sand)' }}
              />
              <Line
                type="monotone"
                dataKey="energyNorm"
                connectNulls
                stroke="var(--accent)"
                strokeWidth={2.4}
                dot={{ r: 3.5, fill: 'var(--accent)', stroke: 'var(--surface-solid)', strokeWidth: 1.5 }}
                activeDot={{ r: 5.5, fill: 'var(--accent)', stroke: 'var(--surface-solid)', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
          {/* Slide a finger along the week to read each day */}
          <div
            {...scrub.bind}
            aria-label="Your week. Slide along to read each day."
            style={{ ...scrub.bind.style, position: 'absolute', top: 0, bottom: 0, left: SIDE, right: SIDE }}
          />
        </div>
        <ScrubLine
          style={{ marginTop: 6 }}
          text={picked ? dayInWords(picked) : null}
          idle={outWeek ? `${outWeek} min outside this week. Slide along to read each day.` : 'Slide along to read each day.'}
        />
        </>
      )}
    </Card>
  );
}
