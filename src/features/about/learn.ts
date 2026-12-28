// What the app learns about you. Two halves:
//  - what you told it (Life → About you): what lifts you, what pulls you in,
//    your goals, when you have energy. Always used, until you clear it.
//  - what it noticed in what you already log: mood, sleep, time outside,
//    screen time, pauses, habits and spending. Only patterns with enough days
//    behind them are shown, each with the numbers it is based on, and you can
//    say "Not really" to hide one for good.
// Nothing leaves the device. Turning learning off hides and stops using the
// noticed half; the data it looks at is yours either way and isn't changed.
import type { AboutYou, AppData, Habit, PauseNeed } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, lastNDays, parseHHMM, todayISO } from '../../lib/date';
import { buildDay, fmtMinute, habitMinute, learnedHabitMinute, isSleepHabit } from '../../lib/dayplan';
import { openFold } from '../../ui/Fold';
import { bestHours, hoursLine, tileHabits, triggers, whatHelped } from './learnMore';

// ---------- What you told it ----------

export type QuestionId = 'lifts' | 'pulls' | 'outside' | 'hardTimes' | 'goals' | 'bestTime';

export interface Question {
  id: QuestionId;
  ask: string;
  why: string; // how the app uses the answer, in one line
  options: string[];
  single?: boolean; // one answer only
  free?: boolean; // you can type your own
}

export const QUESTIONS: Question[] = [
  {
    id: 'lifts', ask: 'What lifts you when you feel flat?', free: true,
    why: 'Offered when you log a low mood, and first when you tap "I\'m bored".',
    options: ['Music', 'A walk', 'Sport', 'Drawing', 'Cooking', 'A shower', 'Calling a friend', 'Reading', 'Playing an instrument', 'Cleaning up'],
  },
  {
    id: 'pulls', ask: 'What pulls you in the most?', free: true,
    why: 'So the heads-up names the thing that actually gets you.',
    options: ['Games', 'Short videos', 'Scrolling social media', 'YouTube', 'Messaging', 'News', 'Streaming shows'],
  },
  {
    id: 'outside', ask: 'What do you like doing outside?', free: true,
    why: 'Mixed into the outing ideas and "I\'m bored".',
    options: ['Walking', 'Cycling', 'Sport', 'Going to a café', 'Parks', 'Shopping', 'Taking photos', 'Meeting friends', 'The gym'],
  },
  {
    id: 'hardTimes', ask: 'When is it hardest to stay off screens?',
    why: 'Until the app has seen enough pauses, this is when the heads-up comes.',
    options: ['After school or work', 'Late at night', 'Weekend mornings', 'When I\'m alone', 'When I\'m bored', 'When I\'m avoiding something'],
  },
  {
    id: 'goals', ask: 'What are you working toward right now?', free: true,
    why: 'Pushes the matching things up on Today.',
    options: ['Less screen time', 'Go out more', 'Get fitter', 'Sleep better', 'Save money', 'See friends more', 'Do well at school', 'Eat better'],
  },
  {
    id: 'bestTime', ask: 'When do you have the most energy?', single: true,
    why: 'Harder things are suggested when you have the most in you.',
    options: ['Morning', 'Afternoon', 'Evening', 'It changes'],
  },
];

const BEST_TIME: Record<string, AboutYou['bestTime']> = { Morning: 'morning', Afternoon: 'afternoon', Evening: 'evening', 'It changes': 'changes' };
const BEST_LABEL: Record<NonNullable<AboutYou['bestTime']>, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', changes: 'It changes' };

/** Your answers to one question, as the chips show them. */
export function answersFor(a: AboutYou | undefined, id: QuestionId): string[] {
  if (!a) return [];
  if (id === 'bestTime') return a.bestTime ? [BEST_LABEL[a.bestTime]] : [];
  return a[id] ?? [];
}

/** Sets your answers to one question (an empty list clears it). */
export function setAnswers(a: AboutYou, id: QuestionId, values: string[]): void {
  const clean = [...new Set(values.map((v) => v.trim()).filter(Boolean))].slice(0, 12);
  if (id === 'bestTime') { a.bestTime = clean[0] ? BEST_TIME[clean[0]] : undefined; return; }
  if (clean.length) a[id] = clean; else delete a[id];
}

export const learningOn = (d: AppData): boolean => d.about?.learning !== false;

const has = (list: string[] | undefined, re: RegExp) => (list ?? []).some((x) => re.test(x));

/** What your goals push up on Today. Small nudges to the scores, never a different look. */
export function goalBoosts(d: AppData) {
  const g = d.about?.goals;
  return {
    outside: has(g, /out|outside|walk|fresh/i) ? 8 : 0,
    fitness: has(g, /fit|sport|gym|run|move|exercise|weight/i) ? 6 : 0,
    sleep: has(g, /sleep|bed/i) ? 6 : 0,
    money: has(g, /money|save|saving|spend|debt/i) ? 10 : 0,
    screens: has(g, /screen|phone|game|scroll/i) ? 6 : 0,
    people: has(g, /friend|people|social|family/i) ? 8 : 0,
  };
}

/** True when it's the part of the day you said you have the most energy. */
export function inBestTime(d: AppData, now = new Date()): boolean {
  const b = d.about?.bestTime;
  const h = now.getHours();
  if (b === 'morning') return h >= 6 && h < 12;
  if (b === 'afternoon') return h >= 12 && h < 17;
  if (b === 'evening') return h >= 17 && h < 22;
  return false;
}

/** The next question worth asking: one you haven't answered or skipped in the last two weeks. */
export function nextQuestion(d: AppData, today = todayISO()): Question | null {
  const a = d.about;
  const skipped = a?.skipped ?? {};
  return QUESTIONS.find((q) => answersFor(a, q.id).length === 0 && !(skipped[q.id] && skipped[q.id] > addDays(today, -14))) ?? null;
}

// ---------- What it noticed ----------

export interface Insight {
  id: string; // stable: the same pattern keeps the same id, so "Not really" sticks
  icon: IconName;
  tone: string; // CSS color
  title: string;
  body: string; // what it's based on, with the numbers
  use?: string; // what the app does with it
}

export interface Learning {
  insights: Insight[];
  /** What it would learn with a little more to go on. */
  waiting: { icon: IconName; text: string }[];
}

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
const r1 = (x: number) => Math.round(x * 10) / 10;
const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const dow = (iso: string) => new Date(iso + 'T12:00:00').getDay();

/**
 * How a day went, 1–5: your star rating if you gave one, else your average
 * mood that day, else your energy check-in. Null when you logged none of them.
 */
export function dayScore(d: AppData, date: string): number | null {
  const rating = d.ratings.find((r) => r.date === date);
  if (rating) return rating.rating;
  const moods = d.moods.filter((m) => m.date === date);
  if (moods.length) return avg(moods.map((m) => m.level));
  const energy = d.energy.find((e) => e.date === date);
  return energy ? energy.level : null;
}

/** Splits scored days in two and compares them. Null unless both sides have enough days and the gap is real. */
function compareDays(days: { date: string; score: number }[], test: (date: string) => boolean | null, minEach = 4, minGap = 0.5) {
  const yes: number[] = [];
  const no: number[] = [];
  for (const x of days) {
    const t = test(x.date);
    if (t === null) continue;
    (t ? yes : no).push(x.score);
  }
  if (yes.length < minEach || no.length < minEach) return null;
  const gap = avg(yes) - avg(no);
  if (Math.abs(gap) < minGap) return null;
  return { yes: r1(avg(yes)), no: r1(avg(no)), nYes: yes.length, nNo: no.length, gap };
}

const PULL_WORD: Partial<Record<PauseNeed, string>> = {
  outside: 'boredom', lonely: 'feeling lonely', rest: 'needing a rest', tired: 'being tired',
  avoid: 'avoiding something', mind: 'something on your mind', play: 'just wanting to play',
};

const HELP_WORD: Record<string, string> = {
  went: 'going outside', rested: 'a real rest', step: 'doing one small step', reached: 'reaching out to someone',
  stopped: 'stopping when the time was up', noted: 'writing it down', back: 'turning back after one breath',
};

/** The two-hour stretch the pause comes up most, from the last 30 days. */
export function pullWindow(d: AppData, today = todayISO()): { start: number; count: number; total: number } | null {
  const since = addDays(today, -30);
  const recent = d.appPauses.filter((p) => p.date >= since);
  if (recent.length < 5) return null;
  const buckets = new Map<number, number>();
  for (const p of recent) {
    const m = parseHHMM(p.at);
    if (m === null) continue;
    const b = Math.floor(m / 120) * 120;
    buckets.set(b, (buckets.get(b) ?? 0) + 1);
  }
  const top = [...buckets.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 3 || top[1] / recent.length < 0.3) return null;
  return { start: top[0], count: top[1], total: recent.length };
}

/** When the heads-up should come: what the pauses show, or else when you said it's hardest. Minutes since midnight. */
export function hardMoment(d: AppData, now = new Date()): { start: number; learned: boolean } | null {
  if (learningOn(d) && !d.about?.dismissed?.includes('pull-time')) {
    const w = pullWindow(d);
    if (w) return { start: w.start, learned: true };
  }
  const h = d.about?.hardTimes ?? [];
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  if (h.includes('Late at night')) return { start: 21 * 60 + 30, learned: false };
  if (h.includes('After school or work') && !weekend) return { start: 16 * 60, learned: false };
  if (h.includes('Weekend mornings') && weekend) return { start: 9 * 60 + 30, learned: false };
  return null;
}

// Today, Life and the pause all ask; work it out once per change to your data.
const cache = new WeakMap<AppData, { today: string; out: Learning }>();

export function learn(d: AppData, today = todayISO()): Learning {
  const hit = cache.get(d);
  if (hit && hit.today === today) return hit.out;
  const out = work(d, today);
  cache.set(d, { today, out });
  return out;
}

function work(d: AppData, today: string): Learning {
  const insights: Insight[] = [];
  const waiting: Learning['waiting'] = [];
  if (!learningOn(d)) return { insights, waiting };

  const days60 = lastNDays(60, today);
  const scored = days60.map((date) => ({ date, score: dayScore(d, date) })).filter((x): x is { date: string; score: number } => x.score !== null);

  // 1. When you feel best, from mood check-ins.
  const moods = d.moods.filter((m) => m.date >= days60[0]);
  const parts: { key: string; label: string; test: (m: number) => boolean }[] = [
    { key: 'morning', label: 'mornings', test: (m) => m < 12 * 60 },
    { key: 'afternoon', label: 'afternoons', test: (m) => m >= 12 * 60 && m < 17 * 60 },
    { key: 'evening', label: 'evenings', test: (m) => m >= 17 * 60 },
  ];
  const byPart = parts.map((p) => {
    const xs = moods.filter((m) => { const t = parseHHMM(m.at); return t !== null && p.test(t); }).map((m) => m.level);
    return { ...p, n: xs.length, avg: avg(xs) };
  }).filter((p) => p.n >= 3);
  if (moods.length >= 10 && byPart.length >= 2) {
    const best = byPart.reduce((a, b) => (b.avg > a.avg ? b : a));
    const worst = byPart.reduce((a, b) => (b.avg < a.avg ? b : a));
    if (best.avg - worst.avg >= 0.6) {
      const said = d.about?.bestTime;
      const differs = said && said !== 'changes' && said !== best.key;
      insights.push({
        id: `mood-best-${best.key}`, icon: 'Smile', tone: 'var(--good)',
        title: `You feel best in the ${best.label}`,
        body: `Your mood averages ${r1(best.avg)} of 5 in the ${best.label} and ${r1(worst.avg)} in the ${worst.label}, from ${moods.length} check-ins.${differs ? ` You said you have the most energy in the ${said}s, so feeling good and having energy may not be the same time for you.` : ''}`,
        use: `The ${worst.label} get gentler, smaller suggestions.`,
      });
    }
  } else if (moods.length < 10) {
    waiting.push({ icon: 'Smile', text: `When you feel best: ${10 - moods.length} more mood check-ins` });
  }

  // 2–5. What your better days have in common.
  if (scored.length >= 10) {
    const goal = d.settings.outdoorGoalMin || 20;
    const outside = compareDays(scored, (date) => d.outdoor.filter((o) => o.date === date).reduce((s, o) => s + o.minutes, 0) >= goal);
    if (outside && outside.gap > 0) {
      insights.push({
        id: 'outside-days', icon: 'Trees', tone: 'var(--ring-outside, var(--good))',
        title: 'Your better days are the ones you get outside',
        body: `Days with ${goal}+ minutes outside average ${outside.yes} of 5. Days without, ${outside.no}. From ${outside.nYes + outside.nNo} days.`,
        use: 'A walk is pushed up on Today when you haven\'t been out yet.',
      });
    }

    const sleepGoal = (d.settings.sleepGoalHours || 8) * 60 - 30;
    const sleep = compareDays(scored, (date) => {
      const s = d.sleepLogs.find((l) => l.date === date);
      return s ? s.minutes >= sleepGoal : null;
    });
    if (sleep && sleep.gap > 0) {
      insights.push({
        id: 'sleep-days', icon: 'Bed', tone: 'var(--accent)',
        title: 'A good night shows the next day',
        body: `After ${r1(sleepGoal / 60)}+ hours of sleep your day averages ${sleep.yes} of 5, and ${sleep.no} after less. From ${sleep.nYes + sleep.nNo} nights.`,
        use: 'Winding down is pushed up a little earlier in the evening.',
      });
    }

    const screenDays = d.screenLogs.filter((l) => l.date >= days60[0]);
    if (screenDays.length >= 8) {
      const sorted = screenDays.map((l) => l.hours).sort((a, b) => a - b);
      const mid = sorted[Math.floor(sorted.length / 2)];
      const screen = compareDays(scored, (date) => {
        const s = d.screenLogs.find((l) => l.date === date);
        return s ? s.hours <= mid : null;
      }, 3);
      if (screen && screen.gap > 0) {
        insights.push({
          id: 'screen-days', icon: 'Phone', tone: 'var(--warn)',
          title: 'Less screen time, better days',
          body: `Days with ${r1(mid)} hours or less on the phone average ${screen.yes} of 5. Heavier days, ${screen.no}. From ${screen.nYes + screen.nNo} days.`,
        });
      }
    }

    const keystone = d.habits.find((h) => h.keystone && !h.archived);
    if (keystone) {
      const ks = compareDays(scored, (date) => d.checks.some((c) => c.habitId === keystone.id && c.date === date));
      if (ks && ks.gap > 0) {
        insights.push({
          id: `keystone-${keystone.id}`, icon: 'Flame', tone: 'var(--ring-habits, var(--accent))',
          title: `"${keystone.name}" really is your keystone`,
          body: `Days you do it average ${ks.yes} of 5, days you don't ${ks.no}. From ${ks.nYes + ks.nNo} days.`,
          use: 'It stays near the top on Today until it\'s done.',
        });
      }
    }

    // Which day of the week tends to go best.
    const byDow = new Map<number, number[]>();
    for (const x of scored) { const k = dow(x.date); byDow.set(k, [...(byDow.get(k) ?? []), x.score]); }
    const dows = [...byDow.entries()].filter(([, xs]) => xs.length >= 3).map(([k, xs]) => ({ k, avg: avg(xs) }));
    if (dows.length >= 4) {
      const all = avg(scored.map((x) => x.score));
      const low = dows.reduce((a, b) => (b.avg < a.avg ? b : a));
      if (all - low.avg >= 0.7) {
        insights.push({
          id: `low-day-${low.k}`, icon: 'CalendarCheck', tone: 'var(--sand)',
          title: `${DAY_NAMES[low.k]} tend to be harder`,
          body: `They average ${r1(low.avg)} of 5, against ${r1(all)} for your days overall.`,
          use: `Worth planning something small to look forward to on ${DAY_NAMES[low.k]}.`,
        });
      }
    }
  } else {
    waiting.push({ icon: 'Sparkles', text: `What your better days have in common: ${10 - scored.length} more days with a mood, energy or day rating` });
  }

  // 6–8. The pause: when it comes up, why, and what helps.
  const w = pullWindow(d, today);
  const pulls = d.about?.pulls;
  const thing = pulls?.length ? pulls[0].toLowerCase() : 'games and apps';
  if (w) {
    insights.push({
      id: 'pull-time', icon: 'Gamepad', tone: 'var(--bad)',
      title: `The pull is strongest between ${fmtMinute(w.start)} and ${fmtMinute((w.start + 120) % 1440)}`,
      body: `${w.count} of your last ${w.total} pauses came then.`,
      use: `A heads-up on Today shortly before, with something better to do. Say "That's me" and your phone reminds you too.`,
    });
  } else if (d.settings.appPause?.enabled) {
    const n = d.appPauses.filter((p) => p.date >= addDays(today, -30)).length;
    if (n < 5) waiting.push({ icon: 'Gamepad', text: `When ${thing} pull hardest: ${5 - n} more pauses` });
  }
  const recent = d.appPauses.filter((p) => p.date >= addDays(today, -30));
  const needs = new Map<PauseNeed, number>();
  for (const p of recent) if (PULL_WORD[p.need]) needs.set(p.need, (needs.get(p.need) ?? 0) + 1);
  const named = [...needs.values()].reduce((s, n) => s + n, 0);
  const topNeed = [...needs.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topNeed && topNeed[1] >= 4 && topNeed[1] / named >= 0.4) {
    insights.push({
      id: `pull-why-${topNeed[0]}`, icon: 'Leaf', tone: 'var(--accent)',
      title: `It's usually ${PULL_WORD[topNeed[0]]}`,
      body: `When the pause asked what you needed, you said that ${topNeed[1]} of ${named} times.`,
      use: topNeed[0] === 'outside' && d.about?.lifts?.length ? 'Your own "lifts" are offered first when you\'re bored.' : undefined,
    });
  }
  const helped = new Map<string, number>();
  for (const p of recent) if (p.helped) helped.set(p.helped, (helped.get(p.helped) ?? 0) + 1);
  const topHelp = [...helped.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topHelp && topHelp[1] >= 3) {
    insights.push({
      id: `helped-${topHelp[0]}`, icon: 'Heart', tone: 'var(--good)',
      title: `What helps most: ${HELP_WORD[topHelp[0]]}`,
      body: `After a pause, that's what you did ${topHelp[1]} times in the last month.`,
    });
  }

  // 9. Your rhythm: when you usually do each habit.
  const rhythm = d.habits
    .filter((h) => !h.archived && h.kind !== 'water')
    .map((h) => {
      let m = learnedHabitMinute(d, h.id, today);
      if (m !== null && isSleepHabit(h) && m < 19 * 60) m = null;
      return m === null ? null : `${h.name} around ${fmtMinute(m)}`;
    })
    .filter((x): x is string => !!x);
  if (rhythm.length) {
    insights.push({
      id: 'rhythm', icon: 'Clock', tone: 'var(--accent)',
      title: 'Your rhythm',
      body: `You usually do ${rhythm.slice(0, 4).join(', ')}.`,
      use: 'Habits come up on Today at your usual time, not a guessed one.',
    });
  } else if (d.habits.some((h) => !h.archived)) {
    waiting.push({ icon: 'Clock', text: 'When you usually do each habit: tick one at least 3 times' });
  }

  // 10. The day habits slip.
  const active = d.habits.filter((h) => !h.archived && h.kind !== 'water');
  if (active.length) {
    const days56 = lastNDays(56, addDays(today, -1));
    const startedAt = d.checks.reduce((m, c) => (c.date < m ? c.date : m), today);
    const counted = days56.filter((x) => x >= startedAt);
    if (counted.length >= 28) {
      const ticked = new Set(d.checks.map((c) => `${c.habitId}|${c.date}`));
      const done = new Map<number, { hit: number; all: number }>();
      for (const date of counted) {
        const k = dow(date);
        const cur = done.get(k) ?? { hit: 0, all: 0 };
        cur.all += active.length;
        cur.hit += active.filter((h) => ticked.has(`${h.id}|${date}`)).length;
        done.set(k, cur);
      }
      const rates = [...done.entries()].map(([k, v]) => ({ k, rate: v.hit / v.all }));
      const overall = avg(rates.map((r) => r.rate));
      const worst = rates.reduce((a, b) => (b.rate < a.rate ? b : a));
      if (overall >= 0.2 && overall - worst.rate >= 0.2) {
        insights.push({
          id: `habit-slip-${worst.k}`, icon: 'Refresh', tone: 'var(--warn)',
          title: `Habits slip on ${DAY_NAMES[worst.k]}`,
          body: `You do ${Math.round(worst.rate * 100)}% of your habits then, against ${Math.round(overall * 100)}% on a usual day.`,
          use: `On ${DAY_NAMES[worst.k]} the tiny versions are suggested first.`,
        });
      }
    }
  }

  // 11. When the money goes.
  const spend = d.transactions.filter((t) => t.amountCents < 0 && !t.recurring && t.date >= days60[0] && t.date <= today);
  if (spend.length >= 10) {
    const byDay = new Map<number, number>();
    for (const t of spend) byDay.set(dow(t.date), (byDay.get(dow(t.date)) ?? 0) + -t.amountCents);
    const total = [...byDay.values()].reduce((s, x) => s + x, 0);
    const top = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && total > 0 && top[1] / total >= 0.27) {
      insights.push({
        id: `spend-day-${top[0]}`, icon: 'Wallet', tone: 'var(--good)',
        title: `Most of your spending happens on ${DAY_NAMES[top[0]]}`,
        body: `${Math.round((top[1] / total) * 100)}% of what you spent in the last two months, from ${spend.length} payments.`,
        use: `"Safe to spend today" shows up on Today on ${DAY_NAMES[top[0]]}.`,
      });
    }
  }

  // 12. What sets off the pull: place, mood, after school.
  const ts = triggers(d, today);
  if (ts.length) {
    insights.push({
      id: 'triggers', icon: 'Bolt', tone: 'var(--bad)',
      title: `The pull usually comes ${ts[0].label}`,
      body: ts.map((t) => `${t.label[0].toUpperCase()}${t.label.slice(1)}: ${t.n} of ${t.of} pauses.`).join(' '),
      use: ts.some((t) => t.id === 'afterSchool' || t.id === 'lowMood') ? 'Today steps in with something better right when that happens.' : undefined,
    });
  } else if (d.appPauses.length > 0 && d.appPauses.filter((p) => p.place).length < 5) {
    waiting.push({ icon: 'Bolt', text: 'What sets off the pull: a few more pauses' });
  }

  // 13. What helped on low days that got better.
  const h = whatHelped(d, today);
  if (h) {
    insights.push({
      id: 'helped-low', icon: 'Heart', tone: 'var(--good)',
      title: `On low days, ${h.label} helps`,
      body: `${h.days} of the ${h.of} days that started low and got better had ${h.label} in them, more than the low days that stayed low.`,
      use: 'When you log a low mood, Today reminds you of it.',
    });
  }

  // 14. Your best hours for hard things.
  const bh = bestHours(d, today);
  if (bh.length) {
    insights.push({
      id: 'best-hours', icon: 'Bolt', tone: 'var(--accent)',
      title: `Your best hours: ${hoursLine(bh)}`,
      body: `Your mood check-ins are highest then (${bh.map((b) => `${Math.round(b.avg * 10) / 10} of 5`).join(' and ')}).`,
      use: 'Tasks that feel hard are pushed up in those hours, and small ones come first outside them.',
    });
  }

  // 15. What you take and skip on Today.
  const th = tileHabits(d);
  if (th.take.length || th.skip.length) {
    insights.push({
      id: 'tiles', icon: 'Sliders', tone: 'var(--sand)',
      title: 'What you take from Today',
      body: [th.take.length ? `You usually go for ${th.take.slice(0, 3).join(', ')}.` : '', th.skip.length ? `You usually skip ${th.skip.slice(0, 3).join(', ')}.` : ''].filter(Boolean).join(' '),
      use: 'What you skip shows up less, what you take a little more.',
    });
  }

  const dismissed = new Set(d.about?.dismissed ?? []);
  return { insights: insights.filter((i) => !dismissed.has(i.id)), waiting };
}

/** A pattern you haven't said "Not really" to, if the app sees it right now. */
export function sees(d: AppData, idStart: string): Insight | undefined {
  return learn(d).insights.find((i) => i.id.startsWith(idStart));
}

/** A thing you said lifts you, picked by the day so it changes. */
export function liftFor(d: AppData, date = todayISO(), offset = 0): string | null {
  const lifts = d.about?.lifts ?? [];
  if (!lifts.length) return null;
  const n = Math.floor(new Date(date + 'T12:00:00').getTime() / 86400000) + offset;
  return lifts[((n % lifts.length) + lifts.length) % lifts.length];
}

/** True when now is in the part of the day your mood is usually lowest (as the app has noticed). */
export function inLowPart(d: AppData, now = new Date()): boolean {
  if (!learn(d).insights.some((i) => i.id.startsWith('mood-best-'))) return false;
  const h = now.getHours();
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return lowPart(d) === part;
}

function lowPart(d: AppData): string | null {
  const since = addDays(todayISO(), -60);
  const sums: Record<string, number[]> = { morning: [], afternoon: [], evening: [] };
  for (const m of d.moods) {
    if (m.date < since) continue;
    const t = parseHHMM(m.at);
    if (t === null) continue;
    sums[t < 720 ? 'morning' : t < 1020 ? 'afternoon' : 'evening'].push(m.level);
  }
  const parts = Object.entries(sums).filter(([, xs]) => xs.length >= 3).map(([k, xs]) => ({ k, a: avg(xs) }));
  if (parts.length < 2) return null;
  return parts.reduce((a, b) => (b.a < a.a ? b : a)).k;
}

/** The weekday habits usually slip, if the app has noticed one (0 = Sunday). */
export function slipDay(d: AppData): number | null {
  const i = learn(d).insights.find((x) => x.id.startsWith('habit-slip-'));
  return i ? Number(i.id.slice('habit-slip-'.length)) : null;
}

/** The weekday most of the money goes, if the app has noticed one (0 = Sunday). */
export function spendDay(d: AppData): number | null {
  const i = learn(d).insights.find((x) => x.id.startsWith('spend-day-'));
  return i ? Number(i.id.slice('spend-day-'.length)) : null;
}

// ---------- Opening "About you" from anywhere ----------
export const ABOUT_FOLD = 'life-g-about';

/** Opens Life with "About you" unfolded and scrolled into view. */
/** About you lives in Settings (it was on Life too). */
export function openAboutYou(navigate: (tab: 'settings') => void): void {
  openFold(ABOUT_FOLD);
  navigate('settings');
}

// ---------- A habit you keep skipping ----------

/** Tiny versions that fit a habit, by its icon. */
export const TINY_IDEAS: Partial<Record<IconName, string>> = {
  Walk: 'Walk to the corner and back',
  GlassFilled: 'One glass of water',
  MoonStars: 'Phone out of the bedroom',
  Stretching: 'One stretch, 30 seconds',
  Book: 'Read one page',
  Activity: 'Five squats',
  Heart: 'Three slow breaths',
  Sun: 'Open the window for a minute',
  Clock: 'Two minutes of it',
  Flame: 'Two minutes of it',
  ChefHat: 'Eat one piece of fruit',
  Check: 'The smallest version, two minutes',
};

export interface Slip {
  habit: Habit;
  done: number; // days done in the last 7
  offer: 'smaller' | 'time';
  tiny?: string; // the smaller version to offer
  time?: number; // the better time to offer, minutes since midnight
  why: string;
}

/**
 * Habits you've skipped a few times this past week, each with one fix: a
 * smaller version if it has none yet, or else a time that suits you better
 * (when you actually tend to do it, or the part of the day you have most energy).
 * Quiet for a week after you take or wave off the offer.
 */
export function slippingHabits(d: AppData, today = todayISO()): Slip[] {
  const week = new Set(lastNDays(7, addDays(today, -1)));
  const snoozed = d.about?.snoozed ?? {};
  const out: Slip[] = [];
  for (const h of d.habits) {
    if (h.archived || h.kind === 'water' || h.targetPerWeek < 3) continue;
    if (snoozed[`slip-${h.id}`] && snoozed[`slip-${h.id}`] > addDays(today, -7)) continue;
    // Only once the habit is old enough to judge: ticked at least once before this week.
    const mine = d.checks.filter((c) => c.habitId === h.id);
    if (!mine.some((c) => c.date < addDays(today, -7))) continue;
    const done = new Set(mine.filter((c) => week.has(c.date)).map((c) => c.date)).size;
    const missed = Math.min(h.targetPerWeek, 7) - done;
    if (missed < 3) continue;
    if (!h.tiny) {
      out.push({ habit: h, done, offer: 'smaller', tiny: TINY_IDEAS[h.icon as IconName] ?? 'Two minutes of it', why: `Done ${done} of the last 7 days.` });
      continue;
    }
    const now = parseHHMM(h.at) ?? learnedHabitMinute(d, h.id, today) ?? habitMinute(h, d.settings.sunsetTime);
    // The days you did do it, when was that?
    const doneAt = mine.filter((c) => c.at && c.date >= addDays(today, -60)).map((c) => parseHHMM(c.at)).filter((x): x is number => x !== null).sort((a, b) => a - b);
    const usual = doneAt.length >= 3 ? Math.round(doneAt[Math.floor(doneAt.length / 2)] / 15) * 15 : null;
    const best = d.about?.bestTime;
    const energy = best === 'morning' ? 9 * 60 : best === 'afternoon' ? 15 * 60 : best === 'evening' ? 19 * 60 : null;
    const pick = isSleepHabit(h) ? null : usual !== null && now !== null && Math.abs(usual - now) >= 90 ? usual : energy !== null && now !== null && Math.abs(energy - now) >= 90 ? energy : null;
    if (pick !== null) {
      out.push({ habit: h, done, offer: 'time', time: pick, why: pick === usual ? `Done ${done} of the last 7 days. When you do manage it, it's usually around ${fmtMinute(pick)}.` : `Done ${done} of the last 7 days. You said you have the most energy in the ${best}.` });
    }
  }
  return out;
}

// ---------- Free time: go somewhere you like ----------

/**
 * If nothing with a time is coming up for at least an hour and it's light,
 * how long you're free (until the next thing, or sunset). Null when you're busy.
 */
export function freeStretch(d: AppData, now = new Date(), sunsetMin: number | null): { until: number | null } | null {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const day = buildDay(d, now).filter((i) => !i.done && (i.kind === 'school' || i.kind === 'meal' || (i.kind === 'task' && i.minute !== null)));
  if (day.some((i) => i.kind === 'school' && i.minute !== null && i.end !== undefined && nowMin >= i.minute && nowMin < i.end)) return null;
  const next = day.filter((i) => i.minute !== null && i.minute > nowMin - 10).sort((a, b) => a.minute! - b.minute!)[0];
  if (next && next.minute! - nowMin < 60) return null;
  const until = next ? next.minute! : sunsetMin;
  if (until !== null && until - nowMin < 60) return null;
  return { until: next ? next.minute! : null };
}

/** A place you like (the one you go to most and haven't been to today), or something you said you like doing outside. */
export function likedPlace(d: AppData, today = todayISO()): { title: string; placeId?: string; line: string } | null {
  const p = d.places.filter((x) => x.visits > 0 && x.lastVisit !== today).sort((a, b) => b.visits - a.visits)[0];
  if (p) return { title: p.name, placeId: p.id, line: `You've been ${p.visits} time${p.visits === 1 ? '' : 's'}, so it seems to suit you.` };
  const like = d.about?.outside?.[0];
  if (like) return { title: like, line: 'You said you like this.' };
  const any = d.places.find((x) => x.lastVisit !== today);
  return any ? { title: any.name, placeId: any.id, line: 'A place you saved.' } : null;
}
