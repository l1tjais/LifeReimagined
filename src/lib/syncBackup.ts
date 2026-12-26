// Automatic safety copies taken right before a Wi-Fi sync, backup import,
// reset or new setup replaces everything on this device. Kept in IndexedDB (not localStorage) so
// they never eat into the small quota the live data uses.

import type { AppData } from '../types';
import { normalize } from './storeFile';

const DB_NAME = 'lifereimagined-backups';
const STORE_NAME = 'snapshots';
const DB_VERSION = 1;
const MAX_SNAPSHOTS = 5;

export type SnapshotReason = 'sync-from-pc' | 'sync-from-phone' | 'import' | 'reset' | 'restore';

export interface SnapshotInfo {
  id: string;
  takenAt: string; // ISO timestamp
  reason: SnapshotReason;
}

interface SnapshotRecord extends SnapshotInfo {
  data: AppData;
}

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function allRecords(db: IDBDatabase): Promise<SnapshotRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as SnapshotRecord[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

const newestFirst = (a: SnapshotInfo, b: SnapshotInfo) => b.takenAt.localeCompare(a.takenAt);

/**
 * Saves a copy of the current data before it gets replaced. Keeps only the
 * newest few copies. Returns false if the copy couldn't be saved, so callers
 * can decide whether to go ahead.
 */
export async function savePreSyncSnapshot(data: AppData, reason: SnapshotReason): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;
  const record: SnapshotRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    takenAt: new Date().toISOString(),
    reason,
    data: structuredClone(data),
  };
  const saved = await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
  if (!saved) return false;

  const extra = (await allRecords(db)).sort(newestFirst).slice(MAX_SNAPSHOTS);
  if (extra.length) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const r of extra) store.delete(r.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  window.dispatchEvent(new CustomEvent('lr:snapshots-changed'));
  return true;
}

/** Lists saved copies, newest first, without loading their data. */
export async function listPreSyncSnapshots(): Promise<SnapshotInfo[]> {
  const db = await openDB();
  if (!db) return [];
  return (await allRecords(db))
    .map(({ id, takenAt, reason }) => ({ id, takenAt, reason }))
    .sort(newestFirst);
}

/** Loads one saved copy, cleaned up so it matches the current data shape. */
export async function loadPreSyncSnapshot(id: string): Promise<AppData | null> {
  const db = await openDB();
  if (!db) return null;
  const record = await new Promise<SnapshotRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as SnapshotRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return record ? normalize(record.data) : null;
}

export const SNAPSHOT_REASON_LABEL: Record<SnapshotReason, string> = {
  'sync-from-pc': 'Before pulling from PC',
  'sync-from-phone': 'Before syncing from phone',
  import: 'Before importing a backup',
  reset: 'Before a reset or new setup',
  restore: 'Before restoring a copy',
};
