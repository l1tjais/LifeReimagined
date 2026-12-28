// Weekly backup files on the phone. Once a week, when the app is open, a full
// backup (the same file "Export backup" makes) is saved to Downloads › LifeReimagined,
// where it stays even if the app is removed. The newest few weekly files are kept.
// On Windows and the web there is no native side, and every call quietly does nothing.
import { registerPlugin } from '@capacitor/core';
import type { AppData } from '../types';
import { isAndroidNative } from './native';
import { prepareTransferData } from './sync';

export interface BackupFile {
  id: string;
  name: string;
  size: number;
  modified: number; // ms since 1970
}

interface BackupPluginApi {
  where(): Promise<{ place: string; keepsAfterUninstall: boolean }>;
  save(opts: { name: string; json: string }): Promise<{ id: string; name: string; size: number }>;
  list(): Promise<{ files: BackupFile[] }>;
  read(opts: { id: string }): Promise<{ json: string }>;
  remove(opts: { id: string }): Promise<void>;
}

const Backup = registerPlugin<BackupPluginApi>('Backup');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_KEY = 'lr-weekly-backup-last';
const FAIL_KEY = 'lr-weekly-backup-failed';
export const WEEKLY_PREFIX = 'lifereimagined-weekly-';
export const KEEP_WEEKLY = 8;

export function backupFilesAvailable(): boolean {
  return isAndroidNative();
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function lastWeeklyBackup(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function lastWeeklyBackupFailed(): boolean {
  try { return localStorage.getItem(FAIL_KEY) === '1'; } catch { return false; }
}

export function weeklyBackupDue(now = Date.now()): boolean {
  const last = lastWeeklyBackup();
  // A clock set back in time also counts as due, so backups never stop.
  return last === null || now - last >= WEEK_MS || now < last;
}

let busy = false;

/** Saves one backup file now. Weekly ones are thinned out to the newest few. */
export async function saveBackupFile(data: AppData, kind: 'weekly' | 'manual'): Promise<BackupFile> {
  if (!backupFilesAvailable()) throw new Error('Backup files are only on the phone');
  const payload = await prepareTransferData(data);
  const name = `${kind === 'weekly' ? WEEKLY_PREFIX : 'lifereimagined-backup-'}${stamp()}.json`;
  const saved = await Backup.save({ name, json: JSON.stringify(payload) });
  if (kind === 'weekly') {
    try {
      localStorage.setItem(LAST_KEY, String(Date.now()));
      localStorage.removeItem(FAIL_KEY);
    } catch { /* ignore */ }
    await pruneWeekly();
  }
  window.dispatchEvent(new CustomEvent('lr:backups-changed'));
  return { id: saved.id, name: saved.name, size: saved.size, modified: Date.now() };
}

/** Called when the app opens or comes back: saves this week's backup if one is due. */
export async function runWeeklyBackupIfDue(data: AppData): Promise<boolean> {
  if (busy || !backupFilesAvailable()) return false;
  if (data.settings.weeklyBackup === false || !data.settings.onboarded) return false;
  if (!weeklyBackupDue()) return false;
  busy = true;
  try {
    await saveBackupFile(data, 'weekly');
    return true;
  } catch {
    try { localStorage.setItem(FAIL_KEY, '1'); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('lr:backups-changed'));
    return false;
  } finally {
    busy = false;
  }
}

async function pruneWeekly(): Promise<void> {
  const weekly = (await listBackupFiles()).filter((f) => f.name.startsWith(WEEKLY_PREFIX));
  for (const f of weekly.slice(KEEP_WEEKLY)) {
    try { await Backup.remove({ id: f.id }); } catch { /* leave it */ }
  }
}

/** Backup files this app saved, newest first. */
export async function listBackupFiles(): Promise<BackupFile[]> {
  if (!backupFilesAvailable()) return [];
  try {
    const { files } = await Backup.list();
    return (Array.isArray(files) ? files : []).sort((a, b) => b.modified - a.modified || b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

export async function readBackupFile(id: string): Promise<unknown> {
  const { json } = await Backup.read({ id });
  return JSON.parse(json) as unknown;
}

export async function backupPlace(): Promise<{ place: string; keepsAfterUninstall: boolean }> {
  try {
    return await Backup.where();
  } catch {
    return { place: 'Downloads › LifeReimagined', keepsAfterUninstall: true };
  }
}
