import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { APP_VERSION, GITHUB_RELEASES_API, GITHUB_RELEASES_URL, NATIVE_SCHEMA } from './version';

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  notes: string;
  releaseUrl: string;
  otaZipUrl?: string;
  apkUrl?: string;
  exeUrl?: string;
  requiresFullApk: boolean;
}

function cleanVersion(v: string): string {
  return v.trim().replace(/^v/i, '');
}

/** Returns >0 if a > b, <0 if a < b, 0 if equal (numeric semver compare). */
export function compareVersions(a: string, b: string): number {
  const pa = cleanVersion(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = cleanVersion(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Confirms the current bundle booted cleanly so CapacitorUpdater never rolls it back. */
export function notifyOtaReady(): void {
  if (!Capacitor.isNativePlatform()) return;
  try {
    void CapacitorUpdater.notifyAppReady().catch(() => {});
  } catch {
    // ignore
  }
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

export async function checkForGitHubUpdate(): Promise<UpdateCheckResult> {
  const res = await fetch(GITHUB_RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });

  if (res.status === 404) {
    return {
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      hasUpdate: false,
      notes: '',
      releaseUrl: GITHUB_RELEASES_URL,
      requiresFullApk: false,
    };
  }

  if (!res.ok) {
    throw new Error(`Could not check releases (${res.status})`);
  }

  const release = (await res.json()) as GitHubRelease;
  const latestVersion = cleanVersion(release.tag_name ?? APP_VERSION);
  const notes = typeof release.body === 'string' ? release.body : '';
  const releaseUrl = typeof release.html_url === 'string' && release.html_url
    ? release.html_url
    : GITHUB_RELEASES_URL;
  const assets = Array.isArray(release.assets) ? release.assets : [];

  const findAsset = (pred: (name: string) => boolean): string | undefined => {
    const match = assets.find((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string' && pred(a.name.toLowerCase()));
    return match?.browser_download_url;
  };

  const otaZipUrl = findAsset((n) => n === 'web-bundle.zip' || (n.includes('bundle') && n.endsWith('.zip')));
  const apkUrl = findAsset((n) => n.endsWith('.apk'));
  const exeUrl = findAsset((n) => n.endsWith('.exe'));

  const schemaMatch = notes.match(/<!--\s*native-schema:\s*(\d+)\s*-->/i);
  const releaseSchema = schemaMatch ? parseInt(schemaMatch[1], 10) : 1;
  const requiresFullApk = releaseSchema > NATIVE_SCHEMA || !otaZipUrl;

  return {
    currentVersion: APP_VERSION,
    latestVersion,
    hasUpdate: compareVersions(latestVersion, APP_VERSION) > 0,
    notes,
    releaseUrl,
    otaZipUrl,
    apkUrl,
    exeUrl,
    requiresFullApk,
  };
}

export async function applyAndroidOtaUpdate(
  zipUrl: string,
  version: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  let listenerHandle: { remove: () => Promise<void> } | null = null;
  try {
    listenerHandle = await CapacitorUpdater.addListener('updaterEvent', (event) => {
      if (event?.type === 'download' && typeof event.data?.percent === 'number') {
        onProgress?.(Math.max(0, Math.min(100, Math.round(event.data.percent))));
      }
    });
    const bundle = await CapacitorUpdater.download({
      url: zipUrl,
      version: cleanVersion(version),
    });
    onProgress?.(100);
    await CapacitorUpdater.set(bundle);
  } finally {
    if (listenerHandle) {
      try {
        await listenerHandle.remove();
      } catch {
        // ignore
      }
    }
  }
}
