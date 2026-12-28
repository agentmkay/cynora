// Pure update-check logic, free of Electron imports so it can be exercised
// from plain Node. The Electron glue (persistence, IPC, cadence) lives in
// updateChecker.ts.
//
// The release repo is PRIVATE: unauthenticated API calls return 404, and an
// expired or scoped-wrong token gets 401/403. Every failure mode resolves to
// "no update" instead of throwing — the check must never break the app, on or
// offline.

export const UPDATE_REPO = "agentmkay/cynora";
export const RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases/latest`;

const API_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const REQUEST_TIMEOUT_MS = 10_000;

export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

/** A completed lookup: either the repo's current release, or why there is
 * none to compare against ("blocked" = GitHub answered but denied access,
 * "transient" = offline, timeout, or an unreadable/unparseable payload). */
export type ReleaseLookup =
  | { ok: true; release: ReleaseInfo }
  | { ok: false; reason: "blocked" | "transient" };

export interface ReleaseInfo {
  tag: string;
  url: string;
}

export type UpdateOutcome =
  | { kind: "up-to-date" }
  | { kind: "available"; latestVersion: string; releaseUrl: string }
  | { kind: "unavailable"; reason: "blocked" | "transient" };

/** "v0.12.3" (pre-release suffixes allowed) -> 0.12.3; null when not x.y.z. */
export function parseSemver(value: string): Semver | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(value.trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** -1 when a is older, 1 when newer, 0 when equal. Unparseable input always
 * compares as equal so a malformed tag can never fake an upgrade. */
export function compareSemver(a: string, b: string): number {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) return 0;
  if (left.major !== right.major) return left.major < right.major ? -1 : 1;
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1;
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1;
  return 0;
}

export async function fetchLatestRelease(token: string | null): Promise<ReleaseLookup> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "cynora-update-checker",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(API_URL, { headers, signal: controller.signal });
    if (!response.ok) return { ok: false, reason: "blocked" };
    const payload = (await response.json().catch(() => null)) as
      | { tag_name?: unknown; html_url?: unknown }
      | null;
    if (typeof payload?.tag_name !== "string" || typeof payload?.html_url !== "string") {
      return { ok: false, reason: "transient" };
    }
    return { ok: true, release: { tag: payload.tag_name, url: payload.html_url } };
  } catch {
    return { ok: false, reason: "transient" };
  } finally {
    clearTimeout(timer);
  }
}

export function evaluateUpdate(currentVersion: string, lookup: ReleaseLookup): UpdateOutcome {
  if (!lookup.ok) return { kind: "unavailable", reason: lookup.reason };
  if (!parseSemver(lookup.release.tag)) return { kind: "unavailable", reason: "transient" };
  if (compareSemver(lookup.release.tag, currentVersion) > 0) {
    return {
      kind: "available",
      latestVersion: lookup.release.tag.replace(/^v/, ""),
      releaseUrl: lookup.release.url,
    };
  }
  return { kind: "up-to-date" };
}

/** One full check: fetch + compare. Never throws and never reports a newer
 * version unless GitHub answered with a strictly newer semver tag. */
export async function checkForUpdate(
  currentVersion: string,
  token: string | null,
): Promise<UpdateOutcome> {
  try {
    return evaluateUpdate(currentVersion, await fetchLatestRelease(token));
  } catch {
    return { kind: "unavailable", reason: "transient" };
  }
}
