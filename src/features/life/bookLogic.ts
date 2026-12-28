// Books: the pages you read each day, your pace, and the book's number (ISBN)
// from its barcode. Everything here works on the phone. The only thing that
// ever goes online is lookupIsbn(), and only the ISBN is sent, after a scan.
import type { Book } from '../../types';
import { lastNDays, todayISO } from '../../lib/date';

// ---------- Pages read ----------

/**
 * Move the bookmark to `page` (use inside update()). Pages forward count as
 * read today; going back (a typo) takes them off today first. Finishes the
 * book on the last page. Returns how many pages that added (can be negative).
 */
export function setPage(b: Book, page: number, today = todayISO()): number {
  const next = Math.max(0, Math.min(b.totalPages, Math.round(page)));
  const delta = next - b.currentPage;
  b.currentPage = next;
  if (delta !== 0) {
    const reads = b.reads ?? (b.reads = []);
    const day = reads.find((r) => r.date === today);
    if (day) day.pages = Math.max(0, day.pages + delta);
    else if (delta > 0) reads.push({ date: today, pages: delta });
    b.reads = reads.filter((r) => r.pages > 0);
    // Keep a year and a bit.
    if (b.reads.length > 400) b.reads = b.reads.slice(-400);
  }
  if (next > 0 && !b.startedAt) b.startedAt = today;
  if (next >= b.totalPages) b.finishedAt = b.finishedAt ?? today;
  else delete b.finishedAt;
  return delta;
}

export interface ReadingWeek {
  /** Pages per day for the last seven days, oldest first. */
  days: { date: string; pages: number }[];
  total: number;
  daysRead: number;
}

/** Pages over the last seven days, across all your books. */
export function readingWeek(books: Book[], today = todayISO()): ReadingWeek {
  const dates = lastNDays(7, today);
  const days = dates.map((date) => ({
    date,
    pages: books.reduce((s, b) => s + (b.reads ?? []).filter((r) => r.date === date).reduce((a, r) => a + r.pages, 0), 0),
  }));
  return { days, total: days.reduce((s, d) => s + d.pages, 0), daysRead: days.filter((d) => d.pages > 0).length };
}

/** Pages read today in this book. */
export const pagesToday = (b: Book, today = todayISO()) => (b.reads ?? []).find((r) => r.date === today)?.pages ?? 0;

/**
 * "At your pace, done in about 9 days", from the last two weeks of this book.
 * Null when there isn't enough to go on (fewer than two reading days).
 */
export function finishLine(b: Book, today = todayISO()): string | null {
  if (b.finishedAt) return null;
  const recent = new Set(lastNDays(14, today));
  const reads = (b.reads ?? []).filter((r) => recent.has(r.date));
  if (reads.length < 2) return null;
  const perDay = reads.reduce((s, r) => s + r.pages, 0) / 14;
  if (perDay <= 0) return null;
  const left = b.totalPages - b.currentPage;
  const daysLeft = Math.ceil(left / perDay);
  if (daysLeft <= 1) return 'At your pace, you could finish it tomorrow';
  if (daysLeft <= 60) return `At your pace, done in about ${daysLeft} days`;
  return null;
}

/** Books finished this calendar year, and their pages. */
export function readThisYear(books: Book[], today = todayISO()): { books: number; pages: number } {
  const y = today.slice(0, 4);
  const done = books.filter((b) => b.finishedAt?.startsWith(y));
  return { books: done.length, pages: done.reduce((s, b) => s + b.totalPages, 0) };
}

// ---------- The book's number ----------

/** Digits only, with an X allowed at the end of an old ISBN-10. */
const clean = (raw: string) => raw.replace(/[^0-9Xx]/g, '').toUpperCase();

function isbn13Ok(d: string): boolean {
  if (!/^\d{13}$/.test(d)) return false;
  const sum = d.split('').reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

function isbn10Ok(d: string): boolean {
  if (!/^\d{9}[\dX]$/.test(d)) return false;
  const sum = d.split('').reduce((s, c, i) => s + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
  return sum % 11 === 0;
}

/**
 * A valid ISBN-13 from a barcode or what you typed (ISBN-10 is turned into
 * ISBN-13), or null. Book barcodes start with 978 or 979; anything else is a
 * shop barcode, not a book.
 */
export function toIsbn13(raw: string): string | null {
  const d = clean(raw);
  if (d.length === 13) return (d.startsWith('978') || d.startsWith('979')) && isbn13Ok(d) ? d : null;
  if (d.length === 10 && isbn10Ok(d)) {
    const body = '978' + d.slice(0, 9);
    const sum = body.split('').reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
    return body + ((10 - (sum % 10)) % 10);
  }
  return null;
}

export const prettyIsbn = (isbn: string) =>
  isbn.length === 13 ? `${isbn.slice(0, 3)}-${isbn.slice(3, 4)}-${isbn.slice(4, 9)}-${isbn.slice(9, 12)}-${isbn.slice(12)}` : isbn;

export interface FoundBook { title: string; author?: string; pages?: number }

const withTimeout = async (url: string, ms = 7000): Promise<Response> => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } finally {
    clearTimeout(t);
  }
};

/**
 * Looks the ISBN up on Open Library (a free, non-profit book catalogue). Only
 * the ISBN is sent: no account, no name, nothing else from the app. Returns
 * null when it isn't known or there is no connection; you then type it in.
 */
export async function lookupIsbn(isbn: string): Promise<FoundBook | null> {
  try {
    const res = await withTimeout(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, { title?: string; subtitle?: string; authors?: { name?: string }[]; number_of_pages?: number; pagination?: string }>;
    const hit = json[`ISBN:${isbn}`];
    if (!hit?.title) return null;
    const fromPagination = hit.pagination ? parseInt(hit.pagination.replace(/[^0-9]/g, ' ').trim().split(/\s+/).pop() ?? '', 10) : NaN;
    const pages = hit.number_of_pages ?? (Number.isFinite(fromPagination) ? fromPagination : undefined);
    return {
      title: hit.title.trim(),
      author: hit.authors?.map((a) => a.name).filter(Boolean).slice(0, 2).join(', ') || undefined,
      pages: pages && pages > 0 && pages < 5000 ? pages : undefined,
    };
  } catch {
    return null;
  }
}
