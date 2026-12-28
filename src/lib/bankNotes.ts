// Payments from bank notifications (Android only, off until you switch it on).
//
// The native side (PaymentNoticeService) listens to notifications, but only keeps
// ones from the apps you picked that mention an amount of money. They wait on the
// phone until this app next opens. Then this file reads the amount and the shop
// name out of each one, adds the payment to Money, and throws the rest of the
// text away. Nothing is sent anywhere.
import { useEffect, useRef } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AppData, Transaction } from '../types';
import { isoOf } from './date';
import { uid } from './format';

export interface RawNotice {
  pkg: string;
  label: string; // the app's name, e.g. "Revolut"
  title: string;
  text: string;
  at: number; // epoch ms the notification was posted
}

export interface NoticeStatus {
  access: boolean; // Android's "notification access" is allowed for this app
  enabled: boolean; // the switch inside the app, as the native side knows it
  waiting: number; // payments waiting to be read
}

interface PaymentNoticesPlugin {
  status(): Promise<NoticeStatus>;
  openAccess(): Promise<void>;
  configure(opts: { enabled: boolean; packages: string[] }): Promise<void>;
  take(): Promise<{ notices: RawNotice[] }>;
}

const PaymentNotices = registerPlugin<PaymentNoticesPlugin>('PaymentNotices');

/** True only in an Android build that has the notification reader built in. */
export function bankNotesAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PaymentNotices');
}

export async function bankNotesStatus(): Promise<NoticeStatus | null> {
  if (!bankNotesAvailable()) return null;
  try { return await PaymentNotices.status(); } catch { return null; }
}

export async function openNotificationAccess(): Promise<void> {
  if (bankNotesAvailable()) await PaymentNotices.openAccess().catch(() => {});
}

export async function configureBankNotes(enabled: boolean, packages: string[]): Promise<void> {
  if (!bankNotesAvailable()) return;
  try { await PaymentNotices.configure({ enabled, packages }); } catch { /* ignore */ }
}

async function takeNotices(): Promise<RawNotice[]> {
  if (!bankNotesAvailable()) return [];
  try {
    const { notices } = await PaymentNotices.take();
    return Array.isArray(notices) ? notices : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- reading one

const CUR = String.raw`(?:[€£$₹¥]|EUR|USD|GBP|CHF|PLN|SEK|NOK|DKK|CZK|HUF|RON|AUD|CAD|INR|Rs\.?|zł|kr)`;
const NUM = String.raw`(\d{1,3}(?:[.,\u00a0 ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const BEFORE = new RegExp(String.raw`${CUR}\s?-?\s?${NUM}`, 'i');
const AFTER = new RegExp(String.raw`${NUM}\s?${CUR}(?![a-z])`, 'i');

/** "1.234,56" or "1,234.56" or "12,40" → cents. */
export function toCents(raw: string): number | null {
  let s = raw.replace(/[\u00a0 ]/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  const sep = Math.max(lastDot, lastComma);
  if (sep !== -1) {
    const tail = s.length - sep - 1;
    const both = lastDot !== -1 && lastComma !== -1;
    if (both || tail <= 2) {
      // The last separator is the decimal point; the others group thousands.
      s = s.slice(0, sep).replace(/[.,]/g, '') + '.' + s.slice(sep + 1);
    } else {
      s = s.replace(/[.,]/g, ''); // "1.234" or "1,234": thousands
    }
  }
  const v = Number(s);
  if (!Number.isFinite(v) || v <= 0 || v > 1_000_000) return null;
  return Math.round(v * 100);
}

// Money coming in, or something that isn't a payment at all.
const NOT_A_PAYMENT = /\b(received|receive|refund(?:ed)?|credited|deposit(?:ed)?|salary|incoming|sent you|you got|top[- ]?up|topped up|cashback|interest|declined|failed|rejected|reversed|cancell?ed|verification|verify|one[- ]time|passcode|otp|security code|code is|login|log in|sign in|statement|offer|reward|win|gutschrift|erhalten|eingang|abgelehnt|reembolso|recibido|remboursement|reçu)\b/i;
// Words that say money went out.
const PAYMENT_WORD = /\b(paid|pay|payment|purchase|purchased|spent|spend|charged|charge|debited|debit|card|transaction|withdrawal|bought|visa|mastercard|maestro|amex|bezahlt|zahlung|kartenzahlung|abbuchung|gezahlt|pago|compra|paiement|achat|betaling|betaald|pagamento|acquisto|płatność|zakup)\b/i;
// Titles that say nothing about the shop.
const GENERIC_TITLE = /\b(payment|paid|purchase|transaction|card|spent|alert|notification|account|bank|wallet|debit|credit|zahlung|bezahlt|pago|compra)\b/i;

const MERCHANT = new RegExp(
  String.raw`(?:\bat|\bto|\bbei|\ban|\bin|\bchez|\ben|@)\s+([A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ&'’.\-*/ ]{0,40}?)(?=\s*(?:[.,!;:()]|\s(?:on|for|with|using|via|from|am|mit|um|le|el|today|card|was|has|is|bezahlt|gezahlt|abgebucht|paid|charged|pagado|payé)\b|\s${CUR}|\s\d|$))`,
  'i',
);

/** Lidl, not LIDL. Leaves mixed case ("McDonald's") alone. */
const tidyName = (s: string): string => {
  let t = s.replace(/\s+/g, ' ').replace(/[*#]+\s*\d*$/, '').replace(/\s+\d{3,}$/, '').trim().replace(/[.\-]+$/, '').trim();
  if (t.length > 2 && t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|[\s&'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
  return t.slice(0, 40);
};

const BAD_MERCHANT = /^(your|you|the|a|an|card|account|my|this|that|ending|online|store|shop|merchant|\d+)$/i;

export interface ParsedPayment { amountCents: number; merchant: string | null }

/**
 * Reads one bank notification. Returns the amount and the shop, or null when it
 * isn't money going out (money in, a declined card, a login code, an offer, a balance).
 */
export function parsePaymentNotice(title: string, text: string, appLabel = ''): ParsedPayment | null {
  const all = `${title}\n${text}`.trim();
  if (!all || NOT_A_PAYMENT.test(all)) return null;
  const m = all.match(BEFORE) ?? all.match(AFTER);
  if (!m) return null;
  // A line that only tells you your balance is not a payment.
  const before = all.slice(0, m.index ?? 0);
  if (/\b(balance|guthaben|saldo|solde|kontostand)\b[^\n]{0,20}$/i.test(before) && !PAYMENT_WORD.test(all)) return null;
  const amountCents = toCents(m[1]);
  if (!amountCents) return null;
  const merchantMatch = all.match(MERCHANT);
  let merchant = merchantMatch ? tidyName(merchantMatch[1]) : '';
  if (!merchant || BAD_MERCHANT.test(merchant) || merchant.length < 2) merchant = '';
  if (!merchant) {
    const t = title.trim();
    if (t && !/\d/.test(t) && t.length <= 40 && !GENERIC_TITLE.test(t) && t.toLowerCase() !== appLabel.trim().toLowerCase()) {
      merchant = tidyName(t);
    }
  }
  // Need either a shop name or a word that says it was a payment.
  if (!merchant && !PAYMENT_WORD.test(all)) return null;
  return { amountCents, merchant: merchant || null };
}

// ---------------------------------------------------------------- category

const KEYWORDS: [RegExp, string][] = [
  [/\b(lidl|aldi|tesco|rewe|edeka|spar|carrefour|sainsbury|asda|morrisons|kaufland|netto|penny|billa|hofer|jumbo|albert heijn|ah to go|coop|migros|biedronka|żabka|zabka|mercadona|auchan|leclerc|intermarch|supermarket|grocer|market|whole foods|trader joe|walmart|costco|iceland|waitrose|m&s food)/i, 'Groceries'],
  [/\b(caf[eé]|coffee|starbucks|costa|pret|mcdonald|burger|kfc|subway|pizza|domino|restaurant|bistro|bar|pub|bakery|b[aä]ckerei|kebab|sushi|uber ?eats|deliveroo|just ?eat|lieferando|wolt|glovo|five guys|nando|greggs|taco)/i, 'Eating out'],
  [/\b(uber|bolt|lyft|free ?now|taxi|train|rail|bahn|db |tfl|metro|bus|tram|transit|ticket machine|shell|bp|esso|aral|total|fuel|petrol|tankstelle|parking|park)/i, 'Transport'],
  [/\b(pharmacy|apotheke|boots|dm |rossmann|superdrug|chemist|doctor|dental|gym|fitness)/i, 'Health'],
  [/\b(steam|playstation|xbox|nintendo|netflix|spotify|disney|cinema|kino|odeon|vue|cineworld|concert|ticketmaster|eventim|museum|bowling|game)/i, 'Fun'],
  [/\b(ikea|hornbach|obi|b&q|homebase|bauhaus|electric|energy|water|rent|miete|internet|vodafone|telekom|o2|ee |three)/i, 'Home'],
];

const normTitle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Picks a category: what you used last time for the same shop, then a guess from
 * the shop's name, then your first category.
 */
export function guessCategory(data: AppData, merchant: string | null): string {
  const cats = data.budgets.map((b) => b.category);
  const fallback = cats.find((c) => c.toLowerCase() === 'other') ?? cats[0] ?? 'Other';
  if (!merchant) return fallback;
  const key = normTitle(merchant);
  const past = [...data.transactions]
    .filter((t) => t.amountCents < 0 && normTitle(t.title) === key)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (past) return past.category;
  for (const [re, cat] of KEYWORDS) {
    if (!re.test(` ${merchant} `)) continue;
    if (!cats.length) return cat;
    const match = cats.find((c) => c.toLowerCase() === cat.toLowerCase());
    if (match) return match;
    break;
  }
  return fallback;
}

// ---------------------------------------------------------------- adding them

const SAME_WITHIN_MS = 5 * 60 * 1000;
const SEEN_KEEP = 80;

/** amount|shop|time, used to skip the same payment shown twice (the bank and Google Wallet, say). */
const seenKey = (p: ParsedPayment, at: number) => `${p.amountCents}|${normTitle(p.merchant ?? '')}|${Math.floor(at / 60000)}`;

const isSeen = (seen: string[], p: ParsedPayment, at: number): boolean => {
  const shop = normTitle(p.merchant ?? '');
  const minute = Math.floor(at / 60000);
  return seen.some((k) => {
    const [a, s, m] = k.split('|');
    if (Number(a) !== p.amountCents) return false;
    if (Math.abs(Number(m) - minute) * 60000 > SAME_WITHIN_MS) return false;
    // Same amount within minutes: the same payment if the shop matches or one side has none.
    return s === shop || !s || !shop;
  });
};

/**
 * Turns waiting notices into payments. Pure, so it can be tested: returns the new
 * transactions and the updated "seen" list. Notices from apps you didn't pick are dropped.
 */
export function noticesToPayments(data: AppData, notices: RawNotice[]): { added: Transaction[]; seen: string[] } {
  const cfg = data.settings.bankNotes;
  const seen = [...(cfg?.seen ?? [])];
  const added: Transaction[] = [];
  if (!cfg?.enabled) return { added, seen };
  const picked = new Map(cfg.apps.map((a) => [a.pkg, a.label]));
  const sorted = notices.filter((n) => n && typeof n.text === 'string').sort((a, b) => a.at - b.at);
  for (const n of sorted) {
    if (!picked.has(n.pkg)) continue;
    const label = picked.get(n.pkg) || n.label || 'your bank';
    const p = parsePaymentNotice(n.title ?? '', n.text ?? '', label);
    if (!p) continue;
    const at = Number(n.at) || Date.now();
    if (isSeen(seen, p, at)) continue;
    seen.push(seenKey(p, at));
    const category = guessCategory({ ...data, transactions: [...data.transactions, ...added] }, p.merchant);
    added.push({
      id: uid(),
      date: isoOf(new Date(at)),
      title: p.merchant ?? 'Card payment',
      amountCents: -p.amountCents,
      category,
      fromApp: label,
      toCheck: true,
    });
  }
  return { added, seen: seen.slice(-SEEN_KEEP) };
}

const EVERY_MS = 60 * 1000;

/**
 * While the app is open (and whenever you come back to it), picks up payments
 * your bank apps showed and adds them to Money. Does nothing when switched off.
 */
export function useBankNotesAuto(
  data: AppData,
  update: (fn: (d: AppData) => void) => void,
  onAdded?: (added: Transaction[]) => void,
) {
  const dataRef = useRef(data);
  dataRef.current = data;
  const updateRef = useRef(update);
  updateRef.current = update;
  const addedRef = useRef(onAdded);
  addedRef.current = onAdded;
  const enabled = !!data.settings.bankNotes?.enabled && data.settings.features?.['money.bankNotes'] !== false && data.settings.features?.money !== false;
  const pkgs = (data.settings.bankNotes?.apps ?? []).map((a) => a.pkg).join(',');

  // Keep the native side in step with the switch and the picked apps.
  useEffect(() => {
    if (!bankNotesAvailable()) return;
    void configureBankNotes(enabled, enabled ? pkgs.split(',').filter(Boolean) : []);
  }, [enabled, pkgs]);

  useEffect(() => {
    if (!enabled || !bankNotesAvailable()) return;
    let busy = false;
    const run = () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      void takeNotices()
        .then((notices) => {
          if (!notices.length) return;
          const { added, seen } = noticesToPayments(dataRef.current, notices);
          updateRef.current((d) => {
            if (!d.settings.bankNotes) return;
            d.settings.bankNotes.seen = seen;
            d.transactions.push(...added);
          });
          if (added.length) addedRef.current?.(added);
        })
        .finally(() => { busy = false; });
    };
    run();
    const timer = window.setInterval(run, EVERY_MS);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [enabled]);
}

/** Apps that look like banks or wallets, so they can be shown first when picking. */
export const looksLikeBank = (label: string): boolean =>
  /bank|revolut|monzo|starling|n26|wise|paypal|wallet|\bpay\b|sparkasse|volksbank|\bing\b|santander|barclays|hsbc|lloyds|natwest|halifax|nationwide|chase|bunq|curve|trade republic|vivid|klarna|commerzbank|deutsche|postbank|dkb|comdirect|raiffeisen|erste|abn|rabobank|bnp|société|credit|crédit|caixa|bbva|sabadell|mbank|pko|millennium|intesa|unicredit|cash|money|finance/i.test(label);
