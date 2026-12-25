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
  otaChecksum?: string;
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
  digest?: string;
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

  const findAssetObj = (pred: (name: string) => boolean): GitHubAsset | undefined =>
    assets.find((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string' && pred(a.name.toLowerCase()));

  const otaAsset = findAssetObj((n) => n === 'web-bundle.zip' || (n.includes('bundle') && n.endsWith('.zip')));
  const otaZipUrl = otaAsset?.browser_download_url;
  const rawDigest = typeof otaAsset?.digest === 'string' ? otaAsset.digest.trim().replace(/^sha256:/i, '').toLowerCase() : '';
  const notesShaMatch = notes.match(/<!--\s*ota-sha256:\s*([a-f0-9]{64})\s*-->/i);
  const otaChecksum = /^[a-f0-9]{64}$/.test(rawDigest)
    ? rawDigest
    : notesShaMatch
      ? notesShaMatch[1].toLowerCase()
      : undefined;
  const apkUrl = findAssetObj((n) => n.endsWith('.apk'))?.browser_download_url;
  const exeUrl = findAssetObj((n) => n.endsWith('.exe'))?.browser_download_url;

  const schemaMatch = notes.match(/<!--\s*native-schema:\s*(\d+)\s*-->/i);
  const releaseSchema = schemaMatch ? parseInt(schemaMatch[1], 10) : 1;
  const requiresFullApk = releaseSchema > NATIVE_SCHEMA || !otaZipUrl || !otaChecksum;

  return {
    currentVersion: APP_VERSION,
    latestVersion,
    hasUpdate: compareVersions(latestVersion, APP_VERSION) > 0,
    notes,
    releaseUrl,
    otaZipUrl,
    otaChecksum,
    apkUrl,
    exeUrl,
    requiresFullApk,
  };
}

export async function applyAndroidOtaUpdate(
  zipUrl: string,
  version: string,
  checksum: string,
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
      checksum,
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
