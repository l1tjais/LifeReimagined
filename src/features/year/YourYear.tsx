// ==================== Your year ====================
// The whole year as small squares, one per day, colored by time outside, mood,
// how the day was or screen time. Slide a finger over the squares (or tap one)
// to read that day. Lives in Out and people > Looking back.
import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { Card, Icon, Segmented } from '../../ui/bits';
import { ScrubLine, scrubDay, useScrub } from '../../ui/Scrub';
import { hapticTap } from '../../lib/native';
import type { AppData } from '../../types';

export type YearColor = 'outside' | 'mood' | 'rating' | 'screens';

const COLOR_KEY = 'lr-year-color';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DayFacts {
  outside: number; // minutes
  mood: number | null; // average of the day's taps, 1-5
  rating: number | null; // 1-5
  note?: string;
  screens: number | null; // hours
}

/** Everything the squares need, looked up by date once. */
export function yearFacts(data: AppData): Map<string, DayFacts> {
  const m = new Map<string, DayFacts>();
  const get = (d: string) => {
    let f = m.get(d);
    if (!f) { f = { outside: 0, mood: null, rating: null, screens: null }; m.set(d, f); }
    return f;
  };
  for (const o of data.outdoor) get(o.date).outside += o.minutes;
  const moodSum = new Map<string, [number, number]>();
  for (const x of data.moods ?? []) {
    const s = moodSum.get(x.date) ?? [0, 0];
    moodSum.set(x.date, [s[0] + x.level, s[1] + 1]);
  }
  for (const [d, [sum, n]] of moodSum) get(d).mood = sum / n;
  for (const r of data.ratings) { const f = get(r.date); f.rating = r.rating; f.note = r.note; }
  for (const s of data.screenLogs) get(s.date).screens = s.hours;
  return m;
}

/** 0 means nothing logged; 1 to 5 are the steps of color. */
export function yearLevel(f: DayFacts | undefined, by: YearColor, goal: number): number {
  if (!f) return 0;
  switch (by) {
    case 'outside': {
      if (f.outside <= 0) return 0;
      const g = Math.max(5, goal);
      if (f.outside >= g * 2) return 5;
      if (f.outside >= g) return 4;
      if (f.outside >= g / 2) return 3;
      return f.outside >= g / 4 ? 2 : 1;
    }
    case 'mood': return f.mood === null ? 0 : Math.max(1, Math.min(5, Math.round(f.mood)));
    case 'rating': return f.rating ?? 0;
    case 'screens': {
      if (f.screens === null) return 0;
      // Fewer hours, better square.
      if (f.screens <= 2) return 5;
      if (f.screens <= 4) return 4;
      if (f.screens <= 6) return 3;
      return f.screens <= 8 ? 2 : 1;
    }
  }
}

// Time outside grows in one green. Mood, the day and screens run from a soft red to green.
const ONE_HUE = [0, 22, 40, 60, 80, 100];
function swatch(by: YearColor, level: number): string {
  if (level === 0) return 'var(--surface-tint)';
  if (by === 'outside') return `color-mix(in srgb, var(--good) ${ONE_HUE[level]}%, transparent)`;
  return [
    '',
    'color-mix(in srgb, var(--bad) 70%, transparent)',
    'color-mix(in srgb, var(--bad) 35%, transparent)',
    'color-mix(in srgb, var(--warn) 45%, transparent)',
    'color-mix(in srgb, var(--good) 50%, transparent)',
    'color-mix(in srgb, var(--good) 88%, transparent)',
  ][level];
}

const LEGEND: Record<YearColor, [string, string]> = {
  outside: ['Less', 'More'],
  mood: ['Rough', 'Great'],
  rating: ['Hard day', 'Great day'],
  screens: ['More screens', 'Less'],
};

function savedColor(): YearColor | null {
  try {
    const v = localStorage.getItem(COLOR_KEY);
    return v === 'outside' || v === 'mood' || v === 'rating' || v === 'screens' ? v : null;
  } catch { return null; }
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const hours = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min} min`);

export function YourYear() {
  const { data } = useStore();
  const reduced = !!useReducedMotion();
  const t = todayISO();
  const thisYear = Number(t.slice(0, 4));
  const goal = data.settings.outdoorGoalMin || 20;

  const facts = useMemo(() => yearFacts(data), [data.outdoor, data.moods, data.ratings, data.screenLogs]);
  const firstYear = useMemo(() => {
    let y = thisYear;
    for (const d of facts.keys()) y = Math.min(y, Number(d.slice(0, 4)) || thisYear);
    return y;
  }, [facts, thisYear]);

  const [year, setYear] = useState(thisYear);
  const [by, setByState] = useState<YearColor>(() => {
    const saved = savedColor();
    if (saved) return saved;
    // Start with whatever there's the most of.
    let out = 0; let mood = 0;
    for (const f of facts.values()) { if (f.outside > 0) out++; if (f.mood !== null) mood++; }
    return mood > out ? 'mood' : 'outside';
  });
  const setBy = (v: YearColor) => {
    setByState(v);
    try { localStorage.setItem(COLOR_KEY, v); } catch { /* fine */ }
  };

  // Every day of the year, in month rows.
  const { days, rows } = useMemo(() => {
    const list: string[] = [];
    const r: { month: number; cells: (number | null)[] }[] = [];
    for (let m = 0; m < 12; m++) {
      const dim = new Date(year, m + 1, 0).getDate();
      const cells: (number | null)[] = [];
      for (let d = 1; d <= 31; d++) {
        if (d > dim) { cells.push(null); continue; }
        cells.push(list.length);
        list.push(iso(year, m, d));
      }
      r.push({ month: m, cells });
    }
    return { days: list, rows: r };
  }, [year]);

  const scrub = useScrub({ count: days.length, mode: 'grid', holdMs: 6000 });
  const picked = scrub.active !== null ? days[scrub.active] : null;

  // One line about the year so far, for the chosen color.
  const summary = useMemo(() => {
    const inYear = days.filter((d) => d <= t).map((d) => facts.get(d)).filter((f): f is DayFacts => !!f);
    switch (by) {
      case 'outside': {
        const out = inYear.filter((f) => f.outside > 0);
        const mins = out.reduce((n, f) => n + f.outside, 0);
        const met = out.filter((f) => f.outside >= goal).length;
        return out.length ? `${out.length} days outside, ${hours(mins)} in all. Goal met on ${met}.` : 'Time outside you log fills these in.';
      }
      case 'mood': {
        const m = inYear.filter((f) => f.mood !== null);
        const good = m.filter((f) => (f.mood ?? 0) >= 3.5).length;
        return m.length ? `${m.length} days with a mood check-in, ${good} of them good or great.` : 'One tap on "How do you feel?" fills these in.';
      }
      case 'rating': {
        const r = inYear.filter((f) => f.rating !== null);
        const avg = r.reduce((n, f) => n + (f.rating ?? 0), 0) / Math.max(1, r.length);
        return r.length ? `${r.length} days rated, ${Math.round(avg * 10) / 10} out of 5 on average.` : 'Rating your day in Check in fills these in.';
      }
      case 'screens': {
        const s = inYear.filter((f) => f.screens !== null);
        const avg = s.reduce((n, f) => n + (f.screens ?? 0), 0) / Math.max(1, s.length);
        return s.length ? `${Math.round(avg * 10) / 10}h a day on screens across ${s.length} days.` : 'Your daily screen time fills these in.';
      }
    }
  }, [by, days, facts, goal, t]);

  const dayText = (d: string): string => {
    const f = facts.get(d);
    const head = scrubDay(d, t);
    if (d > t) return `${head}: still to come`;
    if (!f) return `${head}: nothing logged`;
    const bits: string[] = [];
    if (f.outside > 0) bits.push(`${hours(f.outside)} outside`);
    if (f.mood !== null) bits.push(`mood ${Math.round(f.mood * 10) / 10}`);
    if (f.rating !== null) bits.push(`day ${f.rating}/5`);
    if (f.screens !== null) bits.push(`${Math.round(f.screens * 10) / 10}h screens`);
    return `${head}: ${bits.length ? bits.join(' · ') : 'nothing logged'}`;
  };
  const note = picked ? facts.get(picked)?.note : undefined;

  const goYear = (n: number) => {
    hapticTap();
    scrub.clear();
    setYear(n);
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Your {year}</p>
        {firstYear < thisYear && (
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className="press lr-monthnav" onClick={() => goYear(year - 1)} disabled={year <= firstYear} aria-label="Year before">
              <Icon name="ChevronRight" size={16} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <button type="button" className="press lr-monthnav" onClick={() => goYear(year + 1)} disabled={year >= thisYear} aria-label="Year after">
              <Icon name="ChevronRight" size={16} />
            </button>
          </div>
        )}
      </div>

      <div style={{ overflowX: 'auto', margin: '0 -2px', padding: '0 2px' }}>
        <Segmented<YearColor>
          value={by}
          onChange={setBy}
          options={[
            { value: 'outside', label: 'Outside' },
            { value: 'mood', label: 'Mood' },
            { value: 'rating', label: 'Day' },
            { value: 'screens', label: 'Screens' },
          ]}
        />
      </div>

      <motion.div
        key={year}
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25 }}
        {...scrub.bind}
        role="img"
        aria-label={`Your ${year}, one square per day. ${summary} Slide over the squares to read each day.`}
        style={{
          ...scrub.bind.style,
          display: 'grid', gridTemplateColumns: 'auto repeat(31, minmax(0, 1fr))', gap: 2, alignItems: 'center',
          marginTop: 14, maxWidth: 620,
        }}
      >
        {rows.map(({ month, cells }) => [
          <span key={`m${month}`} style={{ fontSize: 10, color: 'var(--text-muted)', paddingRight: 5, lineHeight: 1 }}>{MONTHS[month]}</span>,
          ...cells.map((idx, c) => {
            if (idx === null) return <span key={`e${month}-${c}`} />;
            const d = days[idx];
            const future = d > t;
            const level = future ? 0 : yearLevel(facts.get(d), by, goal);
            const isToday = d === t;
            const isPicked = scrub.active === idx;
            return (
              <span
                key={d}
                data-scrub={idx}
                style={{
                  aspectRatio: '1', borderRadius: 2,
                  background: future ? 'transparent' : swatch(by, level),
                  boxShadow: isPicked
                    ? '0 0 0 1.5px var(--text)'
                    : isToday ? '0 0 0 1.5px var(--accent)' : future ? 'inset 0 0 0 1px var(--surface-tint-strong)' : 'none',
                  transform: isPicked && !reduced ? 'scale(1.35)' : 'none',
                  position: 'relative', zIndex: isPicked ? 1 : 0,
                  transition: reduced ? 'none' : 'background-color 220ms ease, transform 90ms ease-out',
                }}
              />
            );
          }),
        ])}
      </motion.div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
        <span style={{ marginRight: 2 }}>{LEGEND[by][0]}</span>
        {[1, 2, 3, 4, 5].map((l) => (
          <span key={l} style={{ width: 9, height: 9, borderRadius: 2, background: swatch(by, l) }} />
        ))}
        <span style={{ marginLeft: 2 }}>{LEGEND[by][1]}</span>
      </div>

      <ScrubLine
        style={{ marginTop: 10, whiteSpace: 'normal', minHeight: 36, lineHeight: '18px', fontSize: 12 }}
        text={picked ? dayText(picked) : null}
        idle={summary}
      />
      {note && (
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: 2 }}>“{note}”</p>
      )}
    </Card>
  );
}
