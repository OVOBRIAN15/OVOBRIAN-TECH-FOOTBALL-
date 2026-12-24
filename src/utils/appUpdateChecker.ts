import { APP_CONFIG } from '../config/appConfig';

const CACHE_KEY = 'ovobrian_app_update_cache_v1';
const DISMISSED_KEY = 'ovobrian_dismissed_update_version_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

export interface ReleaseInfo {
  version: string;
  title: string;
  downloadUrl: string;
  releaseUrl: string;
  sizeLabel: string | null;
  summary: string | null;
  source?: 'server' | 'github';
  checkedAt: number;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export function extractSemver(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/v?(\d+)\.(\d+)(?:\.(\d+))?/i);
  if (!match) return null;
  return `${match[1]}.${match[2]}.${match[3] ?? '0'}`;
}

function parseSemverParts(version: string): [number, number, number] {
  const cleaned = extractSemver(version) ?? '0.0.0';
  const [major = 0, minor = 0, patch = 0] = cleaned
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  return [major, minor, patch];
}

export function isNewerVersion(remote: string, current: string): boolean {
  const r = parseSemverParts(remote);
  const c = parseSemverParts(current);
  for (let i = 0; i < 3; i += 1) {
    if (r[i] > c[i]) return true;
    if (r[i] < c[i]) return false;
  }
  return false;
}

function formatBytes(bytes: number | undefined): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function cleanReleaseSummary(body: string | undefined): string | null {
  if (!body) return null;
  const firstLine = body
    .split('\n')
    .map((line) => line.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '').trim())
    .find((line) => line.length > 0);
  if (!firstLine) return null;
  return firstLine.length > 110
    ? `${firstLine.slice(0, 107).trimEnd()}...`
    : firstLine;
}

export function readCachedRelease(): ReleaseInfo | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReleaseInfo>;
    if (
      !parsed ||
      typeof parsed.version !== 'string' ||
      typeof parsed.downloadUrl !== 'string' ||
      typeof parsed.checkedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.checkedAt > CACHE_TTL_MS) return null;
    return {
      version: parsed.version,
      title: parsed.title || `v${parsed.version}`,
      downloadUrl: parsed.downloadUrl,
      releaseUrl: parsed.releaseUrl || APP_CONFIG.latestReleasePageUrl,
      sizeLabel: parsed.sizeLabel ?? null,
      summary: parsed.summary ?? null,
      checkedAt: parsed.checkedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedRelease(info: ReleaseInfo): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage quota errors.
  }
}

export function readDismissedUpdateVersion(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

export function dismissUpdateVersion(version: string): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, version);
  } catch {
    // Ignore storage errors.
  }
}

export async function fetchLatestGitHubRelease(options?: {
  bypassCache?: boolean;
  signal?: AbortSignal;
}): Promise<ReleaseInfo | null> {
  if (!options?.bypassCache) {
    const cached = readCachedRelease();
    if (cached) return cached;
  }

  const checkServerManifest = async (): Promise<ReleaseInfo | null> => {
    try {
      const res = await fetch('/api/app/version', {
        signal: options?.signal,
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        available?: boolean;
        version?: string;
        title?: string;
        downloadUrl?: string;
        releaseUrl?: string;
        sizeLabel?: string | null;
        summary?: string | null;
      };
      if (!data?.available || !data.version || !data.downloadUrl) return null;
      const version = extractSemver(data.version);
      if (!version) return null;
      return {
        version,
        title: data.title?.trim() || `v${version}`,
        downloadUrl: data.downloadUrl,
        releaseUrl: data.releaseUrl || data.downloadUrl,
        sizeLabel: data.sizeLabel ?? null,
        summary: data.summary ?? null,
        source: 'server',
        checkedAt: Date.now(),
      };
    } catch {
      return null;
    }
  };

  const checkGitHub = async (): Promise<ReleaseInfo | null> => {
    try {
      const res = await fetch(APP_CONFIG.latestReleaseApiUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: options?.signal,
        cache: options?.bypassCache ? 'no-store' : 'default',
      });
      if (!res.ok) return null;

      const data = (await res.json()) as GitHubReleaseResponse;
      if (data.draft || data.prerelease) return null;

      const version = extractSemver(data.name) ?? extractSemver(data.tag_name);
      if (!version) return null;

      const assets = Array.isArray(data.assets) ? data.assets : [];
      const apkAsset =
        assets.find(
          (a) => a.name?.toLowerCase() === APP_CONFIG.apkAssetName.toLowerCase(),
        ) ?? assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));

      return {
        version,
        title: data.name?.trim() || `v${version}`,
        downloadUrl:
          apkAsset?.browser_download_url || APP_CONFIG.apkLatestDownloadUrl,
        releaseUrl: data.html_url || APP_CONFIG.latestReleasePageUrl,
        sizeLabel: formatBytes(apkAsset?.size),
        summary: cleanReleaseSummary(data.body),
        source: 'github',
        checkedAt: Date.now(),
      };
    } catch {
      return null;
    }
  };

  const [serverInfo, githubInfo] = await Promise.all([
    checkServerManifest(),
    checkGitHub(),
  ]);

  let chosen: ReleaseInfo | null = null;
  if (serverInfo && githubInfo) {
    chosen = isNewerVersion(serverInfo.version, githubInfo.version)
      ? serverInfo
      : githubInfo;
  } else {
    chosen = serverInfo ?? githubInfo;
  }

  if (chosen) {
    saveCachedRelease(chosen);
  }
  return chosen;
}
