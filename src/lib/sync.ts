import type { AppData } from '../types';
import { getPhotos, isPhotoRef, photoKeyFromRef, savePhoto, toPhotoRef } from './photoStore';
import { normalize } from './storeFile';

const LAST_SYNC_URL_KEY = 'lr-sync-last-url';

export function getSavedSyncUrl(): string {
  try {
    return localStorage.getItem(LAST_SYNC_URL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveSyncUrl(url: string): void {
  try {
    localStorage.setItem(LAST_SYNC_URL_KEY, url.trim());
  } catch {
    // ignore
  }
}

export function normalizeSyncUrl(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return '';
  return clean.startsWith('http://') || clean.startsWith('https://') ? clean : `http://${clean}`;
}

/** Clones AppData and resolves any IndexedDB photo references to inline data URLs. */
export async function prepareTransferData(data: AppData): Promise<AppData> {
  const cloned = structuredClone(data);
  const refs = cloned.weighIns
    .filter((w) => isPhotoRef(w.photo))
    .map((w) => photoKeyFromRef(w.photo!));
  if (refs.length) {
    const photos = await getPhotos(refs);
    for (const w of cloned.weighIns) {
      if (isPhotoRef(w.photo)) {
        const url = photos[photoKeyFromRef(w.photo!)];
        if (url) w.photo = url;
        else delete w.photo;
      }
    }
  }
  return cloned;
}

/** Validates, normalizes, and moves inline photos from transferred data into IndexedDB. */
export async function ingestTransferData(raw: unknown): Promise<AppData> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup format');
  }
  const obj = raw as Partial<AppData>;
  if (!obj.profile || typeof obj.profile !== 'object' || Array.isArray(obj.profile) || !Array.isArray(obj.habits)) {
    throw new Error('Missing profile or habits');
  }
  const clean = normalize(obj);
  if (obj.settings?.onboarded === undefined) clean.settings.onboarded = true;
  if (obj.settings?.tourSeen === undefined) clean.settings.tourSeen = true;

  await Promise.all(
    clean.weighIns
      .filter((w) => w.photo && w.photo.startsWith('data:') && !isPhotoRef(w.photo))
      .map(async (w) => {
        await savePhoto(w.id, w.photo!);
        w.photo = toPhotoRef(w.id);
      }),
  );
  return clean;
}

// Give up after a while instead of spinning for minutes when the PC can't be reached.
const SYNC_TIMEOUT_MS = 20_000;
async function syncFetch(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), SYNC_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    // "Failed to fetch" means nothing to a person; say what to check instead.
    throw new Error(ctrl.signal.aborted
      ? "The PC didn't answer. Check that both are on the same Wi-Fi and sync is on there."
      : "Couldn't reach the PC. Check that both are on the same Wi-Fi and the address is right.");
  } finally {
    window.clearTimeout(timer);
  }
}

export async function pullFromSyncHost(url: string, pin: string): Promise<AppData> {
  const base = normalizeSyncUrl(url);
  if (!base) throw new Error('Enter the PC sync address first');
  saveSyncUrl(base);
  const res = await syncFetch(`${base}/data`, {
    method: 'GET',
    headers: { 'X-LR-Pin': pin.trim() },
  });
  if (res.status === 401) throw new Error('Wrong PIN');
  if (!res.ok) throw new Error(`Sync failed (${res.status})`);
  const json = await res.json();
  return ingestTransferData(json);
}

export async function pushToSyncHost(url: string, pin: string, data: AppData): Promise<void> {
  const base = normalizeSyncUrl(url);
  if (!base) throw new Error('Enter the PC sync address first');
  saveSyncUrl(base);
  const payload = await prepareTransferData(data);
  const res = await syncFetch(`${base}/data`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-LR-Pin': pin.trim(),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) throw new Error('Wrong PIN');
  if (!res.ok) throw new Error(`Sync failed (${res.status})`);
}

export function encodeSyncQr(url: string, pin: string): string {
  return `lr-sync://pair?url=${encodeURIComponent(url.trim())}&pin=${encodeURIComponent(pin.trim())}`;
}

export function decodeSyncQr(raw: string): { url: string; pin: string } | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.startsWith('lr-sync://pair')) {
    try {
      const parsed = new URL(text);
      const url = parsed.searchParams.get('url')?.trim() ?? '';
      const pin = parsed.searchParams.get('pin')?.trim() ?? '';
      if (url && pin) return { url, pin };
    } catch {
      return null;
    }
  }
  try {
    const obj = JSON.parse(text) as { url?: unknown; pin?: unknown };
    if (typeof obj.url === 'string' && typeof obj.pin === 'string') {
      const url = obj.url.trim();
      const pin = obj.pin.trim();
      if (url && pin) return { url, pin };
    }
  } catch {
    // not JSON
  }
  return null;
}
