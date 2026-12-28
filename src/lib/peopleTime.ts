// Calls and texts as people time (Android, off until you switch it on in Life › People).
// The phone side only hands back calls and texts with numbers you linked to your people,
// as counts: when, and how long a call lasted. Message text is never read.
// On Windows and the web there is no native side: every call quietly does nothing.
import { useEffect, useRef } from 'react';
import { registerPlugin } from '@capacitor/core';
import type { AppData, TalkDay } from '../types';
import { isAndroidNative } from './native';
import { isoOf } from './date';
import { addTalks, phoneKey } from '../features/people/peopleLogic';

interface Row { key: string; at: number; kind: 'call' | 'text'; sec?: number }

interface PeopleTimeApi {
  status(): Promise<{ calls: boolean; texts: boolean }>;
  ask(opts: { calls: boolean; texts: boolean }): Promise<{ calls: boolean; texts: boolean }>;
  openAppInfo(): Promise<void>;
  pickContact(): Promise<{ picked: boolean; name?: string; number?: string }>;
  read(opts: { keys: string[]; since: number; until: number }): Promise<{ rows: Row[] }>;
}

const PeopleTime = registerPlugin<PeopleTimeApi>('PeopleTime');

/** The first read looks this far back. */
export const FIRST_READ_DAYS = 30;
const DAY_MS = 86_400_000;
const EVERY_MS = 15 * 60_000;

export const peopleTimeBuiltIn = (): boolean => isAndroidNative();

export async function peopleTimeStatus(): Promise<{ calls: boolean; texts: boolean }> {
  if (!peopleTimeBuiltIn()) return { calls: false, texts: false };
  try { return await PeopleTime.status(); } catch { return { calls: false, texts: false }; }
}

export async function askPeopleTime(): Promise<{ calls: boolean; texts: boolean }> {
  if (!peopleTimeBuiltIn()) return { calls: false, texts: false };
  try { return await PeopleTime.ask({ calls: true, texts: true }); } catch { return { calls: false, texts: false }; }
}

export async function openAppInfo(): Promise<void> {
  if (!peopleTimeBuiltIn()) return;
  try { await PeopleTime.openAppInfo(); } catch { /* nothing to open */ }
}

/** Android's own contact picker: shares just the one contact picked. */
export async function pickContact(): Promise<{ name: string; number: string } | null> {
  if (!peopleTimeBuiltIn()) return null;
  try {
    const r = await PeopleTime.pickContact();
    return r.picked && r.number ? { name: r.name ?? '', number: r.number } : null;
  } catch { return null; }
}

/** Turn matched rows into one row a day. */
export function rowsToDays(rows: Row[]): TalkDay[] {
  const byDay = new Map<string, TalkDay>();
  for (const r of rows) {
    const date = isoOf(new Date(r.at));
    const d = byDay.get(date) ?? { date, callMin: 0, calls: 0, texts: 0 };
    if (r.kind === 'call') { d.calls += 1; d.callMin += Math.max(1, Math.round((r.sec ?? 0) / 60)); }
    else d.texts += 1;
    byDay.set(date, d);
  }
  return [...byDay.values()];
}

/** Read new calls and texts for everyone with a linked number. */
let reading = false;
let again = false;

export async function syncPeopleTime(get: () => AppData, update: (fn: (d: AppData) => void) => void): Promise<void> {
  if (reading) { again = true; return; }
  reading = true;
  try {
    do {
      again = false;
      await readOnce(get, update);
      // Give the saved changes a moment to land before a second pass reads them.
      if (again) await new Promise((r) => setTimeout(r, 50));
    } while (again);
  } finally { reading = false; }
}

async function readOnce(get: () => AppData, update: (fn: (d: AppData) => void) => void): Promise<void> {
  const data = get();
  if (!data.settings.people?.fromPhone || !peopleTimeBuiltIn()) return;
  const st = await peopleTimeStatus();
  if (!st.calls && !st.texts) return;
  const until = Date.now();
  const found: { id: string; days: TalkDay[]; from: number | undefined }[] = [];
  for (const p of data.people) {
    const keys = (p.phones ?? []).map(phoneKey).filter((k) => k.length >= 6);
    if (!keys.length) continue;
    const since = p.talksUpTo && p.talksUpTo <= until ? p.talksUpTo : until - FIRST_READ_DAYS * DAY_MS;
    try {
      const { rows } = await PeopleTime.read({ keys, since, until });
      found.push({ id: p.id, days: rowsToDays(rows), from: p.talksUpTo });
    } catch {
      return; // try again next time; nothing was half-counted
    }
  }
  if (!found.length) return;
  update((d) => {
    if (!d.settings.people?.fromPhone) return; // switched off while reading
    for (const f of found) {
      const p = d.people.find((x) => x.id === f.id);
      // Another read already counted this stretch, or the numbers changed meanwhile: skip, never count twice.
      if (!p || p.talksUpTo !== f.from) continue;
      addTalks(p, f.days);
      p.talksUpTo = until;
    }
  });
}

/** Forget every counted call and text. "Last talked" dates stay. */
export function forgetPeopleTime(d: AppData): void {
  for (const p of d.people) {
    delete p.talks;
    delete p.talksUpTo;
  }
}

/** Reads on opening the app, coming back to it, and every 15 minutes while open. */
export function usePeopleTimeAuto(data: AppData, update: (fn: (d: AppData) => void) => void) {
  const dataRef = useRef(data);
  dataRef.current = data;
  const updateRef = useRef(update);
  updateRef.current = update;
  const on = !!data.settings.people?.fromPhone;
  // A new or changed number reads again straight away.
  const linked = data.people.map((p) => `${p.id}:${(p.phones ?? []).join(',')}:${p.talksUpTo ? 1 : 0}`).join('|');
  useEffect(() => {
    if (!on || !peopleTimeBuiltIn()) return;
    let busy = false;
    let lastRun = 0;
    const run = (force = false) => {
      if (busy || document.visibilityState === 'hidden') return;
      if (!force && Date.now() - lastRun < 60_000) return;
      busy = true;
      lastRun = Date.now();
      void syncPeopleTime(() => dataRef.current, (fn) => updateRef.current(fn)).finally(() => { busy = false; });
    };
    const onVisible = () => run();
    run(true);
    const timer = window.setInterval(() => run(), EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [on, linked]);
}
