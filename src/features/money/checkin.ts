// The five-minute monthly money check-in: what last month came to, and when to offer it.
import type { AppData } from '../../types';
import { todayISO } from '../../lib/date';

/** "2026-12" → "2026-11". */
export const prevMonth = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** "2026-11" → "November". */
export const monthName = (ym: string): string =>
  new Date(`${ym}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long' });

export interface MonthTotals {
  spent: number;
  income: number;
  byCategory: { category: string; cents: number }[];
  noSpendDays: number; // days you marked and really spent nothing
  count: number; // payments
}

export function monthTotals(d: AppData, ym: string): MonthTotals {
  const tx = d.transactions.filter((t) => t.date.slice(0, 7) === ym);
  const cats = new Map<string, number>();
  let spent = 0;
  let income = 0;
  const spentDays = new Set<string>();
  for (const t of tx) {
    if (t.amountCents < 0) {
      spent += -t.amountCents;
      spentDays.add(t.date);
      cats.set(t.category, (cats.get(t.category) ?? 0) - t.amountCents);
    } else {
      income += t.amountCents;
    }
  }
  const byCategory = [...cats.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents);
  const noSpendDays = (d.noSpendDays ?? []).filter((x) => x.slice(0, 7) === ym && !spentDays.has(x)).length;
  return { spent, income, byCategory, noSpendDays, count: tx.filter((t) => t.amountCents < 0).length };
}

/** The check-in for this month, if done. */
export const checkinFor = (d: AppData, ym: string = todayISO().slice(0, 7)) =>
  (d.moneyCheckins ?? []).find((c) => c.month === ym);

/**
 * Offer the check-in on Money in the first ten days of a month, until it's done
 * or you say "not this month". Only once there's something to look back on.
 */
export function checkinDue(d: AppData, today: string = todayISO()): boolean {
  const ym = today.slice(0, 7);
  if (Number(today.slice(8, 10)) > 10) return false;
  if (checkinFor(d, ym) || d.settings.checkinSkipped === ym) return false;
  const last = prevMonth(ym);
  return d.transactions.some((t) => t.date.slice(0, 7) === last) || d.budgets.length > 0 || d.fixedBills.length > 0;
}
