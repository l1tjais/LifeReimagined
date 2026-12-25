export const money = (cents: number, currency = 'USD'): string => {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: Math.abs(cents) % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
};

export const kg = (v: number): string => `${v.toFixed(1)} kg`;

export const pct = (v: number): string => `${Math.round(v * 100)}%`;

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
