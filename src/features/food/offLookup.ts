// Looks a barcode up on Open Food Facts, a free, open food database with good
// coverage of European (and Romanian) supermarket products. Only the barcode
// is sent: no account, no name, nothing else from the app. Can be switched off
// in Food > Targets, and then you type the numbers from the label instead.
import type { FoodItem } from '../../types';

const withTimeout = async (url: string, ms = 8000): Promise<Response> => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } finally {
    clearTimeout(t);
  }
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export type Lookup = { found: Omit<FoodItem, 'id'> } | { missing: true } | { offline: true };

export async function lookupBarcode(code: string): Promise<Lookup> {
  const clean = code.replace(/\D/g, '');
  let res: Response;
  try {
    res = await withTimeout(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,product_name_en,product_name_ro,brands,nutriments,serving_quantity,quantity`);
  } catch {
    return { offline: true };
  }
  if (res.status === 404) return { missing: true };
  if (!res.ok) return { offline: true };
  try {
    const json = (await res.json()) as { status?: number; product?: Record<string, unknown> };
    const p = json.product;
    if (!p || json.status === 0) return { missing: true };
    const n = (p.nutriments ?? {}) as Record<string, unknown>;
    const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== null ? Math.round(num(n['energy_100g'])! / 4.184) : null);
    const name = String(p.product_name_en || p.product_name || p.product_name_ro || '').trim();
    if (!name || kcal === null) return { missing: true };
    const quantity = String(p.quantity ?? '').toLowerCase();
    const serving = num(p.serving_quantity);
    return {
      found: {
        name,
        brand: String(p.brands ?? '').split(',')[0].trim() || undefined,
        barcode: clean,
        unit: /\b(ml|cl|l)\b/.test(quantity) ? 'ml' : 'g',
        per100: {
          kcal: Math.round(kcal),
          protein: Math.round((num(n['proteins_100g']) ?? 0) * 10) / 10,
          carbs: Math.round((num(n['carbohydrates_100g']) ?? 0) * 10) / 10,
          fat: Math.round((num(n['fat_100g']) ?? 0) * 10) / 10,
        },
        serving: serving && serving > 0 && serving < 2000 ? Math.round(serving) : undefined,
        source: 'off',
      },
    };
  } catch {
    return { missing: true };
  }
}
