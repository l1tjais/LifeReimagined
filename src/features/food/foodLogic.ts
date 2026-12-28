// The maths behind Food: what you ate, your trend weight, and how much you burn.
// Everything is worked out on the phone from what you logged. Nothing is sent anywhere.
import type { AppData, FoodEntry, FoodItem, FoodSlot, Per100, WeighIn } from '../../types';
import { addDays, todayISO } from '../../lib/date';
import { BASIC_FOODS } from './baseFoods';

export const KCAL_PER_KG = 7700;

// ---------- Amounts ----------
export const forGrams = (p: Per100, grams: number): Per100 => ({
  kcal: Math.round((p.kcal * grams) / 100),
  protein: Math.round((p.protein * grams) / 10) / 10,
  carbs: Math.round((p.carbs * grams) / 10) / 10,
  fat: Math.round((p.fat * grams) / 10) / 10,
});

export interface DayTotals extends Per100 { entries: FoodEntry[] }

export function dayTotals(d: AppData, date: string): DayTotals {
  const entries = d.foodLog.filter((e) => e.date === date);
  const sum = (k: keyof Per100) => Math.round(entries.reduce((s, e) => s + (e[k] || 0), 0) * 10) / 10;
  return { entries, kcal: Math.round(sum('kcal')), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };
}

export function slotForTime(now = new Date()): FoodSlot {
  const h = now.getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  if (h < 18) return 'snack';
  return 'dinner';
}

export const SLOT_LABEL: Record<FoodSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
export const SLOTS: FoodSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

// ---------- Trend weight ----------
// The scale jumps with water and salt. The trend moves 10% of the way toward each
// new weigh-in (more when days were skipped), so one salty dinner barely moves it.
export interface TrendPoint { date: string; kg: number; trend: number; id: string; photo?: string }

const dayGap = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);

export function trendSeries(weighIns: WeighIn[]): TrendPoint[] {
  const sorted = [...weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const out: TrendPoint[] = [];
  let t = 0;
  sorted.forEach((w, i) => {
    if (i === 0) t = w.kg;
    else {
      const gap = Math.max(1, dayGap(sorted[i - 1].date, w.date));
      const a = 1 - Math.pow(0.9, gap);
      t = t + a * (w.kg - t);
    }
    out.push({ date: w.date, kg: w.kg, trend: Math.round(t * 100) / 100, id: w.id, photo: w.photo });
  });
  return out;
}

/** The trend on a day: the last trend value on or before it. */
export function trendOn(series: TrendPoint[], date: string): number | null {
  let v: number | null = null;
  for (const p of series) { if (p.date <= date) v = p.trend; else break; }
  return v;
}

export const latestTrend = (d: AppData): number | null => {
  const s = trendSeries(d.weighIns);
  return s.length ? s[s.length - 1].trend : null;
};

// ---------- How much you burn (adaptive) ----------
export interface BurnEstimate {
  burn: number; // kcal a day
  start: number; // the starting guess it began from
  fromData: number | null; // what your logs and weight alone say
  avgIntake: number | null;
  knownDays: number; // days in the window with a full log or a rough total
  skippedDays: number; // days marked untracked, or with too little logged to count
  trendChange: number | null; // kg, start to end of the window
  spanDays: number;
  stage: 'guess' | 'learning' | 'settled';
}

const WINDOW = 28;
/** Below this, a day looks half-logged and is left out rather than counted as eating very little. */
const MIN_LOGGED_KCAL = 800;

export function startGuess(d: AppData): number {
  const own = d.settings.food?.startBurn;
  if (own && own > 800) return own;
  const kg = latestTrend(d) ?? d.profile.startWeightKg ?? 75;
  return Math.round((kg * 30) / 10) * 10;
}

/** What you ate on a day for the maths: a number, or null when it shouldn't count. */
export function intakeFor(d: AppData, date: string): number | null {
  const mark = d.foodDays.find((f) => f.date === date);
  if (mark?.kind === 'untracked') return null;
  if (mark?.kind === 'rough') return mark.kcal && mark.kcal > 0 ? mark.kcal : null;
  const k = dayTotals(d, date).kcal;
  return k >= MIN_LOGGED_KCAL ? k : null;
}

export function burnEstimate(d: AppData, today = todayISO()): BurnEstimate {
  const start = startGuess(d);
  const end = addDays(today, -1); // today isn't finished yet
  const from = addDays(end, -(WINDOW - 1));
  let known = 0; let total = 0; let skipped = 0;
  for (let i = 0; i < WINDOW; i++) {
    const day = addDays(from, i);
    const k = intakeFor(d, day);
    if (k === null) {
      const anything = d.foodLog.some((e) => e.date === day) || d.foodDays.some((f) => f.date === day);
      if (anything) skipped++;
    } else { known++; total += k; }
  }
  const series = trendSeries(d.weighIns);
  const inWindow = series.filter((p) => p.date >= from && p.date <= end);
  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const spanDays = first && last ? dayGap(first.date, last.date) : 0;
  const avgIntake = known ? Math.round(total / known) : null;
  let fromData: number | null = null;
  let trendChange: number | null = null;
  if (avgIntake !== null && known >= 5 && inWindow.length >= 4 && spanDays >= 7) {
    trendChange = Math.round((last.trend - first.trend) * 100) / 100;
    fromData = Math.round(avgIntake - (trendChange * KCAL_PER_KG) / spanDays);
  }
  let burn = start;
  let stage: BurnEstimate['stage'] = 'guess';
  if (fromData !== null) {
    const w = Math.min(1, known / 21) * Math.min(1, spanDays / 14);
    burn = start * (1 - w) + fromData * w;
    stage = w >= 0.9 ? 'settled' : 'learning';
  }
  burn = Math.round(Math.max(1200, Math.min(5000, burn)) / 10) * 10;
  return { burn, start, fromData, avgIntake, knownDays: known, skippedDays: skipped, trendChange, spanDays, stage };
}

// ---------- Targets ----------
export interface Targets extends Per100 { goal: 'lose' | 'maintain' | 'gain'; pace: number; change: number }

export function targets(d: AppData, est = burnEstimate(d)): Targets {
  const s = d.settings.food ?? {};
  const goal = s.goal ?? 'lose';
  const pace = goal === 'maintain' ? 0 : s.pace ?? (goal === 'gain' ? 0.25 : 0.5);
  const change = Math.round((pace * KCAL_PER_KG) / 7 / 10) * 10;
  const raw = goal === 'lose' ? est.burn - change : goal === 'gain' ? est.burn + change : est.burn;
  const kcal = Math.round(Math.max(1200, raw) / 10) * 10;
  const kg = latestTrend(d) ?? d.profile.startWeightKg ?? 75;
  const protein = s.protein && s.protein > 0 ? s.protein : Math.round((1.8 * kg) / 5) * 5;
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { goal, pace, change, kcal, protein, carbs, fat };
}

// ---------- Finding foods ----------
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function allFoods(d: AppData): FoodItem[] {
  // Your own foods first, then the basics you haven't replaced.
  return [...d.foods, ...BASIC_FOODS];
}

export const findFood = (d: AppData, id: string | undefined): FoodItem | undefined =>
  id ? d.foods.find((f) => f.id === id) ?? BASIC_FOODS.find((f) => f.id === id) : undefined;

/** How often each food was eaten in the last 60 days. */
function countUses(d: AppData, slot?: FoodSlot): Map<string, { n: number; grams: number }> {
  const since = addDays(todayISO(), -60);
  const m = new Map<string, { n: number; grams: number }>();
  for (const e of d.foodLog) {
    if (!e.foodId || e.date < since || (slot && e.slot !== slot)) continue;
    const c = m.get(e.foodId) ?? { n: 0, grams: e.grams };
    c.n += 1; c.grams = e.grams; // the last amount you had
    m.set(e.foodId, c);
  }
  return m;
}

export function searchFoods(d: AppData, q: string, limit = 30): FoodItem[] {
  const counts = countUses(d);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = allFoods(d).filter((f) => {
    if (!words.length) return true;
    const hay = fold(`${f.name} ${f.brand ?? ''}`);
    return words.every((w) => hay.includes(w));
  });
  const score = (f: FoodItem) => (counts.get(f.id)?.n ?? 0) * 10 + (f.source === 'basic' ? 0 : 5);
  return list.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name)).slice(0, limit);
}

/** "Likely right now": what you usually have at this time of day. Only suggested, never filled in. */
export function likelyNow(d: AppData, slot: FoodSlot, limit = 4): { food: FoodItem; grams: number }[] {
  const today = todayISO();
  const already = new Set(d.foodLog.filter((e) => e.date === today).map((e) => e.foodId));
  return [...countUses(d, slot).entries()]
    .filter(([id, c]) => c.n >= 2 && !already.has(id))
    .sort((a, b) => b[1].n - a[1].n)
    .map(([id, c]) => ({ food: findFood(d, id), grams: c.grams }))
    .filter((x): x is { food: FoodItem; grams: number } => !!x.food)
    .slice(0, limit);
}

/** A saved meal's numbers per one whole meal. */
export function mealTotals(d: AppData, meal: FoodItem): { grams: number; per: Per100 } {
  let grams = 0; const per: Per100 = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const p of meal.parts ?? []) {
    const f = findFood(d, p.foodId);
    if (!f) continue;
    const a = forGrams(f.per100, p.grams);
    grams += p.grams; per.kcal += a.kcal; per.protein += a.protein; per.carbs += a.carbs; per.fat += a.fat;
  }
  return { grams, per };
}

// ---------- Weekly view ----------
export function weekIntake(d: AppData, today = todayISO()): { date: string; kcal: number | null; mark?: 'untracked' | 'rough' }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const mark = d.foodDays.find((f) => f.date === date);
    const logged = dayTotals(d, date).kcal;
    if (mark?.kind === 'untracked') return { date, kcal: null, mark: 'untracked' as const };
    if (mark?.kind === 'rough') return { date, kcal: mark.kcal ?? null, mark: 'rough' as const };
    return { date, kcal: logged || null };
  });
}
