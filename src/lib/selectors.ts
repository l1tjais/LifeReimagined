import type { AppData } from '../types';
import { addDays, daysInMonth, todayISO, lastNDays } from './date';

export const habitsToday = (d: AppData) => d.habits.filter((h) => !h.archived);

export const checkedOn = (d: AppData, habitId: string, date: string) =>
  d.checks.some((c) => c.habitId === habitId && c.date === date);

export const doneCountToday = (d: AppData) =>
  habitsToday(d).filter((h) => checkedOn(d, h.id, todayISO())).length;

// Week completion across all active habits (last 7 days)
export const weekCompletion = (d: AppData): number => {
  const habits = habitsToday(d);
  if (!habits.length) return 0;
  const days = lastNDays(7);
  let total = 0;
  for (const h of habits) for (const day of days) if (checkedOn(d, h.id, day)) total += 1;
  return total / (habits.length * 7);
};

// Streak for a habit (consecutive days up to today, today optional)
export const habitStreak = (d: AppData, habitId: string): number => {
  let streak = 0;
  let day = todayISO();
  if (!checkedOn(d, habitId, day)) day = addDays(day, -1); // allow today not yet done
  while (checkedOn(d, habitId, day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
};

// ---- Money ----
export const txThisMonth = (d: AppData) => {
  const month = todayISO().slice(0, 7);
  return d.transactions.filter((t) => t.date.slice(0, 7) === month);
};

// Spending paid from the going-out pot is already set aside, so category
// budgets don't count it (only what goes past the pot does, see outingPot).
export const spentInCategory = (d: AppData, category: string): number => {
  return txThisMonth(d)
    .filter((t) => t.category === category && t.amountCents < 0 && t.pot !== 'outing')
    .reduce((s, t) => s + Math.abs(t.amountCents), 0);
};

/** The going-out pot this month: what you set aside, what you've used, what's left. */
export const outingPot = (d: AppData): { limit: number; spent: number; left: number; over: number } => {
  const limit = Math.max(0, Math.round(d.settings.outingPotCents ?? 0));
  const spent = txThisMonth(d)
    .filter((t) => t.amountCents < 0 && t.pot === 'outing')
    .reduce((s, t) => s + Math.abs(t.amountCents), 0);
  return { limit, spent, left: Math.max(0, limit - spent), over: Math.max(0, spent - limit) };
};

export const totalSpentThisMonth = (d: AppData): number =>
  txThisMonth(d).filter((t) => t.amountCents < 0).reduce((s, t) => s + Math.abs(t.amountCents), 0);

export const totalIncomeThisMonth = (d: AppData): number =>
  txThisMonth(d).filter((t) => t.amountCents > 0).reduce((s, t) => s + t.amountCents, 0);

// Days left in the current calendar month, counting today (1 on the last day).
export const daysLeftInMonth = (): number => {
  const t = todayISO();
  return Math.max(1, daysInMonth(t) - Number(t.slice(8, 10)) + 1);
};

// Days until next payday (useful for display; budgets themselves are monthly).
// 0 on payday itself. A payday past the end of a short month (e.g. the 31st in
// April) falls on that month's last day.
export const daysToPayday = (d: AppData): number => {
  const t = todayISO();
  const today = Number(t.slice(8, 10));
  const pd = Math.max(1, Math.round(d.profile.payday) || 1);
  const dim = daysInMonth(t);
  const thisMonthPay = Math.min(pd, dim);
  if (thisMonthPay >= today) return thisMonthPay - today;
  const nextMonth = addDays(t, dim - today + 1); // 1st of next month
  return dim - today + Math.min(pd, daysInMonth(nextMonth));
};

export const budgetTotals = (d: AppData) => {
  const limit = d.budgets.reduce((s, b) => s + b.limitCents, 0);
  const spent = d.budgets.reduce((s, b) => s + spentInCategory(d, b.category), 0);
  return { limit, spent, remaining: limit - spent };
};

export const monthlySafeSummary = (
  d: AppData,
): { source: 'budgets' | 'income' | 'unset'; limit: number; spent: number; remaining: number; dailySafe: number } => {
  const days = daysLeftInMonth();
  const bt = budgetTotals(d);
  const pot = outingPot(d);
  if (d.budgets.length > 0 && bt.limit > 0) {
    // Going past the going-out pot comes out of the everyday money.
    const spent = bt.spent + pot.over;
    return {
      source: 'budgets',
      limit: bt.limit,
      spent,
      remaining: bt.limit - spent,
      dailySafe: Math.max(0, Math.round((bt.limit - spent) / days)),
    };
  }
  if (d.profile.monthlyIncomeCents > 0) {
    const fixedCents = d.fixedBills.reduce((s, b) => s + Math.max(0, b.amountCents), 0);
    // The going-out pot is set aside up front, so what's spent from it doesn't count again.
    const limit = Math.max(0, d.profile.monthlyIncomeCents - fixedCents - pot.limit);
    const spent = totalSpentThisMonth(d) - Math.min(pot.spent, pot.limit);
    const remaining = limit - spent;
    return {
      source: 'income',
      limit,
      spent,
      remaining,
      dailySafe: Math.max(0, Math.round(remaining / days)),
    };
  }
  return { source: 'unset', limit: 0, spent: 0, remaining: 0, dailySafe: 0 };
};

export const safeToSpend = (d: AppData): number => {
  const summary = monthlySafeSummary(d);
  return Math.round(summary.remaining / daysLeftInMonth());
};

/** When a bill next falls due (today counts), and which month that is. */
export const nextBillDate = (dayOfMonth: number, from: string = todayISO()): { date: string; daysUntil: number } => {
  const today = Number(from.slice(8, 10));
  const dim = daysInMonth(from);
  const dueThis = Math.min(Math.max(1, Math.round(dayOfMonth)), dim);
  if (dueThis >= today) return { date: addDays(from, dueThis - today), daysUntil: dueThis - today };
  const firstNext = addDays(from, dim - today + 1);
  const dueNext = Math.min(Math.max(1, Math.round(dayOfMonth)), daysInMonth(firstNext));
  const daysUntil = dim - today + dueNext;
  return { date: addDays(from, daysUntil), daysUntil };
};

export const upcomingBills = (
  d: AppData,
  windowDays = 5,
): Array<{ id: string; name: string; amountCents: number; dayOfMonth: number; daysUntil: number; date: string }> => {
  return d.fixedBills
    .filter((b) => typeof b.dayOfMonth === 'number' && b.dayOfMonth >= 1 && b.dayOfMonth <= 31)
    .map((b) => {
      const next = nextBillDate(b.dayOfMonth!);
      return { id: b.id, name: b.name, amountCents: b.amountCents, dayOfMonth: b.dayOfMonth!, daysUntil: next.daysUntil, date: next.date, paid: b.paidMonth === next.date.slice(0, 7) };
    })
    .filter((b) => !b.paid && b.daysUntil <= windowDays)
    .map(({ paid: _paid, ...b }) => b)
    .sort((a, b) => a.daysUntil - b.daysUntil || b.amountCents - a.amountCents);
};

export const daysSinceStart = (d: AppData): number | null => {
  const created = d.baseline?.createdAt;
  if (!created || !/^\d{4}-\d{2}-\d{2}$/.test(created)) return null;
  const [cy, cm, cd] = created.split('-').map(Number);
  const t = todayISO();
  const [ty, tm, td] = t.split('-').map(Number);
  const startUtc = Date.UTC(cy, cm - 1, cd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.floor((todayUtc - startUtc) / 86400000);
  return Math.max(1, diffDays + 1);
};

// ---- Weight ----
export const latestWeight = (d: AppData): number | null => {
  if (!d.weighIns.length) return null;
  const sorted = [...d.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  return sorted[sorted.length - 1].kg;
};

export const weightDelta30 = (d: AppData): number => {
  const sorted = [...d.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return 0;
  const cutoff = addDays(todayISO(), -30);
  const recent = sorted.filter((w) => w.date >= cutoff);
  const first = recent[0] ?? sorted[0];
  const last = sorted[sorted.length - 1];
  return last.kg - first.kg;
};

export const weightSeries = (d: AppData, days: number) => {
  const cutoff = addDays(todayISO(), -days);
  return [...d.weighIns]
    .filter((w) => w.date >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));
};

// ---- Meals ----
// "Chicken thighs 4" -> "Chicken thighs"; "Peanut butter 2 tbsp" -> "Peanut butter";
// "Black pepper" stays "Black pepper"; "Salmon fillet 2" -> "Salmon fillet".
const QTY_UNITS = new Set([
  'g', 'gr', 'kg', 'mg', 'ml', 'l', 'cl', 'dl', 'oz', 'lb', 'lbs',
  'tbsp', 'tbs', 'tsp', 'cup', 'cups', 'glass', 'glasses',
  'clove', 'cloves', 'slice', 'slices', 'head', 'heads', 'piece', 'pieces', 'pcs', 'pc',
  'can', 'cans', 'pack', 'packs', 'bunch', 'bunches', 'handful', 'handfuls', 'pinch', 'pinches',
  'sprig', 'sprigs', 'stick', 'sticks', 'fillet', 'fillets', 'sheet', 'sheets',
  'large', 'medium', 'small', 'whole', 'half',
]);
const TRAILING_QUALIFIERS = new Set(['drizzle', 'dash', 'splash', 'pinch', 'knob']);
const QTY_NUMBER = /^\d+([.,/]\d+)?$/;
const QTY_ATTACHED = /^\d+([.,/]\d+)?(g|gr|kg|mg|ml|l|cl|dl|oz|lb|lbs|tbsp|tbs|tsp|pcs|pc)$/i;

const cleanToken = (w: string): string => w.toLowerCase().replace(/[().]/g, '');

export const ingredientName = (ing: string): string => {
  const words = ing.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return ing.trim();
  const out = [...words];
  if (out.length > 2 && cleanToken(out[out.length - 2]) === 'to' && cleanToken(out[out.length - 1]) === 'taste') {
    out.pop();
    out.pop();
  }
  while (out.length > 1) {
    const last = cleanToken(out[out.length - 1]);
    const prev = cleanToken(out[out.length - 2]);
    if (QTY_ATTACHED.test(last) || QTY_NUMBER.test(last)) {
      out.pop();
    } else if (out.length > 2 && QTY_UNITS.has(last) && (QTY_NUMBER.test(prev) || QTY_ATTACHED.test(prev))) {
      out.pop();
      out.pop();
    } else if (TRAILING_QUALIFIERS.has(last)) {
      out.pop();
    } else {
      break;
    }
  }
  // Something like "2 eggs" would leave only the number — keep the original then.
  if (out.length === 0 || out.every((w) => QTY_NUMBER.test(cleanToken(w)))) return ing.trim();
  return out.join(' ');
};

export const mealsToday = (d: AppData) =>
  d.mealPlan.filter((m) => m.date === todayISO());

export const recipeById = (d: AppData, id: string) => d.recipes.find((r) => r.id === id);

export const kcalToday = (d: AppData): number =>
  mealsToday(d).reduce((s, m) => s + (recipeById(d, m.recipeId)?.kcal ?? 0), 0);

export const proteinToday = (d: AppData): number =>
  mealsToday(d).reduce((s, m) => s + (recipeById(d, m.recipeId)?.protein ?? 0), 0);

// ---- Tasks ----
export const tasksToday = (d: AppData) =>
  d.tasks.filter((t) => t.date === todayISO() && !t.done);

// ---- Energy ----
// Average energy level per day over the last `days` days (oldest → newest).
// Returns one point per day, in order; `level` is the mean of that day's
// entries rounded to one decimal, or null when nothing was logged that day.
export const energySeries = (
  d: AppData,
  days = 7,
): { date: string; level: number | null }[] => {
  const byDate = new Map<string, number[]>();
  for (const e of d.energy) {
    const arr = byDate.get(e.date);
    if (arr) arr.push(e.level);
    else byDate.set(e.date, [e.level]);
  }
  return lastNDays(days).map((date) => {
    const vals = byDate.get(date);
    if (!vals || !vals.length) return { date, level: null };
    const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
    return { date, level: Math.round(avg * 10) / 10 };
  });
};

export const energyToday = (d: AppData): number | null => {
  const t = todayISO();
  const vals = d.energy.filter((e) => e.date === t).map((e) => e.level);
  if (!vals.length) return null;
  return Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
};

export const latestEnergy = (d: AppData): { level: number; date: string } | null => {
  if (!d.energy.length) return null;
  const sorted = [...d.energy].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  return { level: last.level, date: last.date };
};

export const tasksUpcoming = (d: AppData) =>
  d.tasks
    .filter((t) => !t.done && t.date && t.date > todayISO())
    .sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')));

// ---- Anti-browser pauses ----
export const pausesOn = (d: AppData, date: string): number =>
  d.pauses.filter((p) => p.date === date).length;

export const pausesToday = (d: AppData): number => pausesOn(d, todayISO());

export const pausesLast7 = (d: AppData): number => {
  const days = lastNDays(7);
  return d.pauses.filter((p) => days.includes(p.date)).length;
};

// ---- Daily Energy quest ----
// Turns the passive 7-day energy chart into a small, winnable daily goal:
// log once, clear your "energy bar". Streaks reward consistency, not intensity.
export interface EnergyQuest {
  today: number | null;
  goal: number;
  met: boolean;
  logged: number; // days logged in the last 7
  streak: number; // consecutive days (back from today/yesterday) that met the goal
  series: { date: string; level: number | null }[];
}

export const energyQuest = (d: AppData): EnergyQuest => {
  const goal = d.settings.energyGoal;
  const series = energySeries(d, 7);
  const today = energyToday(d);
  const logged = series.filter((p) => p.level !== null).length;

  // Average energy per day across all history (same rule as energyToday/energySeries).
  const acc = new Map<string, { sum: number; n: number }>();
  for (const e of d.energy) {
    const a = acc.get(e.date);
    if (a) { a.sum += e.level; a.n += 1; } else acc.set(e.date, { sum: e.level, n: 1 });
  }
  const avgOn = (day: string): number | null => {
    const a = acc.get(day);
    return a ? Math.round((a.sum / a.n) * 10) / 10 : null;
  };

  // Consecutive goal-meeting days back from today (today optional until logged) — no cap.
  let streak = 0;
  let day = todayISO();
  if (avgOn(day) === null) day = addDays(day, -1);
  for (let i = 0; i < 3660; i += 1) {
    const avg = avgOn(day);
    if (avg === null || avg < goal) break;
    streak += 1;
    day = addDays(day, -1);
  }

  return { today, goal, met: today !== null && today >= goal, logged, streak, series };
};

// ---- No-spend day streak ----
export interface NoSpendSummary {
  streak: number;
  noSpendToday: boolean;
  /** You pressed "No-spend day" today and nothing has been spent since. */
  markedToday: boolean;
  daysLast7: { date: string; spentCents: number; marked: boolean }[];
  countLast7: number;
  /** Days this month you marked as no-spend (and really spent nothing). */
  markedThisMonth: number;
}

export const noSpendSummary = (d: AppData): NoSpendSummary => {
  const spentByDate = new Map<string, number>();
  let earliestExpense: string | null = null;
  for (const t of d.transactions) {
    if (t.amountCents >= 0) continue;
    spentByDate.set(t.date, (spentByDate.get(t.date) ?? 0) + Math.abs(t.amountCents));
    if (earliestExpense === null || t.date < earliestExpense) earliestExpense = t.date;
  }

  const today = todayISO();
  // A marked day only counts while nothing was spent that day.
  const marked = new Set((d.noSpendDays ?? []).filter((x) => !spentByDate.get(x)));
  const daysLast7 = lastNDays(7).map((date) => ({
    date,
    spentCents: spentByDate.get(date) ?? 0,
    marked: marked.has(date),
  }));
  const countLast7 = daysLast7.filter((x) => x.spentCents === 0).length;
  const noSpendToday = (spentByDate.get(today) ?? 0) === 0;
  const markedToday = marked.has(today);
  const month = today.slice(0, 7);
  const markedThisMonth = [...marked].filter((x) => x.slice(0, 7) === month).length;

  // Brand-new account with no recorded expenses shouldn't report a fake 365-day streak.
  if (earliestExpense === null) {
    // Days you marked still make a streak.
    let streak = 0;
    let day = markedToday ? today : addDays(today, -1);
    while (marked.has(day) && streak < 365) { streak += 1; day = addDays(day, -1); }
    return { streak, noSpendToday: true, markedToday, daysLast7, countLast7, markedThisMonth };
  }

  let streak = 0;
  let day = today;
  for (let i = 0; i < 365; i += 1) {
    if ((spentByDate.get(day) ?? 0) > 0) break;
    streak += 1;
    if (day <= earliestExpense) break;
    day = addDays(day, -1);
  }
  return { streak, noSpendToday, markedToday, daysLast7, countLast7, markedThisMonth };
};
