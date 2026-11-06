import {SecureStorage} from './storage';
import {AccessibilityInfo} from 'react-native';

/** * Returns true when console.log statements for network discovery should be shown. * In production, respects the user's reduce-motion setting; in development, always shown. */
function shouldShowNetworkDiscoveryLogs(): boolean {
  if (__DEV__) return true; // Always show in dev
  try {
    return !AccessibilityInfo.isReduceMotionEnabled();
  } catch {
    // If AccessibilityInfo is not available, show logs as fallback    return true;
  }
}

/** * PayGuard API base URL. Expo inlines EXPO_PUBLIC_API_BASE_URL at build time. The default intentionally
 * uses the Android emulator host alias so local Android builds do not depend on a
 * machine-specific LAN address. Use an HTTPS tunnel or production URL for devices.
 */
const DEFAULT_API_BASE_URL = 'http://10.0.2.2:5001';

/**
 * Whether a user-supplied API server address is honoured.
 *
 * Dev builds only. In a release build the API is whatever was baked in at build time:
 * an editable address turns an unlocked device (or anyone who can reach the server-settings
 * screen) into a credential-harvesting vector, because the app would then POST real logins
 * and OTPs to whatever host was entered. Set EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE=true for an
 * internal test build that needs to repoint at a staging server.
 */
export const SERVER_OVERRIDE_ENABLED =
  __DEV__ || process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE === 'true';

/** Strips whitespace and trailing slashes without falling back to a default. */
function trimUrl(value: string | null | undefined): string {
  return value?.trim().replace(/\/+$/, '') ?? '';
}

/**
 * Build-time list of alternative API servers a release build may switch between.
 *
 * Comma-separated, e.g. `EXPO_PUBLIC_ALT_SERVERS=https://staging.payguard.ng,https://api.payguard.ng`.
 *
 * A release build must not accept a free-typed address (see SERVER_OVERRIDE_ENABLED), but
 * "this build can only ever talk to one hardcoded host" is operationally brittle — a wrong
 * value at build time leaves testers with a dead app and no recovery, which is exactly the
 * situation the free-text editor existed to fix. Choosing from a fixed, build-time list keeps
 * the set of trusted hosts under the release engineer's control instead of the device holder's.
 */
export const ALLOWED_SERVER_OVERRIDES: string[] = (process.env.EXPO_PUBLIC_ALT_SERVERS ?? '')
  .split(',')
  .map(trimUrl)
  .filter(url => /^https?:\/\//i.test(url))
  .filter((url, index, all) => all.indexOf(url) === index);

/**
 * True when the build offers a fixed set of servers to switch between. Unlike
 * SERVER_OVERRIDE_ENABLED this is safe in a release build: the destinations are decided at
 * build time, so it cannot be pointed at an attacker's host.
 */
export const SERVER_CHOICE_ENABLED = ALLOWED_SERVER_OVERRIDES.length > 0;

/** The servers this build may be pointed at (empty unless the build opted in). */
export function getSelectableServers(): string[] {
  return [...ALLOWED_SERVER_OVERRIDES];
}

/** Local dev URLs that physical devices cannot reach. */
const LOCAL_DEV_URLS = ['http://localhost:5001', 'http://10.0.2.2:5001', 'http://127.0.0.1:5001'];

/** Port the dev API server listens on (Docker publishes it on 0.0.0.0). */
const DEV_PORT = 5001;

function normalizeBaseUrl(value: string | undefined): string {
  const url = value?.trim().replace(/\/+$/, '');
  return url || DEFAULT_API_BASE_URL;
}

export const API_BASE_URL = normalizeBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL);

export function getDefaultBaseUrl(): string {
  return API_BASE_URL;
}

/** URL suitable for a full health/readiness connectivity diagnostic. */
export function getReadinessUrl(url?: string): string {
  return `${url || API_BASE_URL}/api/health/ready`;
}

/**
 * Dependency-free liveness URL, used for reachability probes.
 *
 * `/api/health/ready` returns 503 whenever Postgres/Redis are degraded, which made
 * discovery reject API servers that could still serve requests — including the
 * consent contract, which needs no dependencies at all. Liveness answers whenever
 * the API process is up, which is the only thing "is this our server?" needs.
 */
export function getLivenessUrl(url?: string): string {
  return `${url || API_BASE_URL}/api/health`;
}

// ── LAN IP auto-detection ───────────────────────────────────────────────

/**
 * Check if the env var points to a local dev URL that physical devices
 * cannot reach (localhost, 10.0.2.2, etc.).
 */
function isLocalDevUrl(url: string): boolean {
  return LOCAL_DEV_URLS.some(local => url.startsWith(local));
}

/** Quick liveness probe. Returns true if the URL responds with 2xx. */
async function probeUrl(url: string, timeoutMs = 2000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(getLivenessUrl(url), {
      method: 'GET',
      signal: controller.signal,
      headers: {'Content-Type': 'application/json'},
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Discover the device's own LAN IP via the RTCPeerConnection ICE trick.
 * Works on React Native builds that ship WebRTC; resolves null otherwise
 * (plain Hermes builds usually have no RTCPeerConnection — the static
 * fallback list and manual EXPO_PUBLIC_API_BASE_URL still apply then).
 */
function detectDeviceIp(timeoutMs = 1500): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const PC = (global as any).RTCPeerConnection;
      if (!PC) { resolve(null); return; }
      const pc = new PC({iceServers: []});
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ip: string | null) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { pc.close(); } catch {}
        resolve(ip);
      };
      timer = setTimeout(() => finish(null), timeoutMs);
      pc.onicecandidate = (event: any) => {
        if (!event || !event.candidate) return;
        const match = (event.candidate.candidate || '').match(/(\d+\.\d+\.\d+\.\d+)/);
        if (!match) return;
        const ip = match[1];
        if (ip.startsWith('0.') || ip.startsWith('169.254.') || ip.startsWith('127.')) return;
        finish(ip);
      };
      pc.createDataChannel('probe');
      pc.createOffer()
        .then((offer: any) => pc.setLocalDescription(offer))
        .catch(() => {});
    } catch {
      resolve(null);
    }
  });
}

/** 192.168.1.57 → "192.168.1" */
function subnetPrefixOf(ip: string): string {
  const parts = ip.split('.');
  return `${parts[0]}.${parts[1]}.${parts[2]}`;
}

/**
 * Prioritized shortlist — probed first because they cover the most common
 * setups: the device itself, the gateway (the host PC IS the gateway when
 * tethered), common Docker Desktop host addresses, and well-known fallbacks.
 */
function buildPriorityCandidates(deviceIp: string | null, subnetPrefix: string | null): string[] {
  const candidates: string[] = [];

  // Host aliases that need no LAN knowledge: 10.0.2.2 is the Android emulator's
  // gateway to the host PC (and localhost/127.0.0.1 cover iOS simulators and web).
  // These matter when EXPO_PUBLIC_API_BASE_URL is a hardcoded address that has
  // gone stale — the configured URL is no longer one of these aliases, so without
  // them an emulator would have no candidate to fall back to.
  candidates.push(...LOCAL_DEV_URLS);

  if (deviceIp) candidates.push(`http://${deviceIp}:${DEV_PORT}`);
  if (subnetPrefix) {
    candidates.push(`http://${subnetPrefix}.1:${DEV_PORT}`);   // gateway / router
    candidates.push(`http://${subnetPrefix}.100:${DEV_PORT}`); // common Docker Desktop host
    candidates.push(`http://${subnetPrefix}.101:${DEV_PORT}`);
    candidates.push(`http://${subnetPrefix}.102:${DEV_PORT}`);
    candidates.push(`http://${subnetPrefix}.2:${DEV_PORT}`);
  }
  // Well-known fallback IPs for common setups
  candidates.push(`http://192.168.1.1:${DEV_PORT}`);
  candidates.push(`http://192.168.0.1:${DEV_PORT}`);
  candidates.push(`http://10.0.0.1:${DEV_PORT}`);
  candidates.push(`http://172.17.0.1:${DEV_PORT}`);   // Docker bridge
  candidates.push(`http://172.18.0.1:${DEV_PORT}`);
  candidates.push(`http://10.255.255.1:${DEV_PORT}`); // Docker for Windows host
  return [...new Set(candidates)];
}

/**
 * Full /24 sweep (x.2–x.254). This is what actually finds the host PC when it
 * sits at an "uncommon" address (e.g. 192.168.1.57) — Docker publishes the API
 * on 0.0.0.0, so ANY address of the host machine answers.
 */
function buildSubnetSweep(subnetPrefix: string, exclude: Set<string>): string[] {
  const urls: string[] = [];
  for (let i = 2; i <= 254; i++) {
    const url = `http://${subnetPrefix}.${i}:${DEV_PORT}`;
    if (!exclude.has(url)) urls.push(url);
  }
  return urls;
}

/**
 * Probe all URLs in parallel; resolve with the first reachable one.
 * Array order wins ties (earlier = higher priority).
 */
async function probeFirstReachable(urls: string[], timeoutMs: number): Promise<string | null> {
  const results = await Promise.allSettled(
    urls.map(async (url) => ((await probeUrl(url, timeoutMs)) ? url : null))
  );
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) return result.value;
  }
  return null;
}

/**
 * Sweep the subnet in bounded batches (64 probes × 800ms each) with early
 * exit as soon as one host answers. Worst case ≈ 4 batches ≈ 3.2s.
 */
async function sweepSubnet(subnetPrefix: string, exclude: Set<string>): Promise<string | null> {
  const urls = buildSubnetSweep(subnetPrefix, exclude);
  const BATCH = 64;
  for (let i = 0; i < urls.length; i += BATCH) {
    const winner = await probeFirstReachable(urls.slice(i, i + BATCH), 800);
    if (winner) return winner;
  }
  return null;
}

/**
 * Resolves the best API base URL at runtime.
 *
 * Strategy:
 *  1. Probe the configured env URL (production/staging/tunnel, or a hardcoded LAN
 *     IP). A LAN IP can go stale when DHCP reassigns the host PC's address, so
 *     it is verified before being trusted.
 *  2. If the env URL is unreachable:
 *     a. Check storage for a previously-discovered URL that still works.
 *     b. If the env var is a local dev URL (localhost/10.0.2.2), probe it
 *        (emulators can reach 10.0.2.2 even when LAN discovery can't).
 *     c. Probe a prioritized shortlist (gateway, common Docker hosts, …).
 *     d. Sweep the device's full /24 subnet — finds the host PC at ANY address.
 *     e. Fall back to the env var (the contract screen surfaces a clear error).
 *
 * This runs once per app session and is cached in memory.
 */
let resolvedUrl: string | null = null;
let resolvePromise: Promise<string> | null = null;

export async function resolveApiBaseUrl(): Promise<string> {
  // Return immediately if already resolved in this session
  if (resolvedUrl) return resolvedUrl;

  // Deduplicate concurrent calls
  if (resolvePromise) return resolvePromise;

  resolvePromise = (async () => {
    // A user-set override (Settings → Connection) is authoritative and is NOT
    // probed: it exists precisely to rescue devices where automatic discovery
    // can't reach the server (firewall, unusual subnet, tunnel). If it is wrong
    // the screens surface the usual "Cannot reach the server" error.
    const override = await readServerOverride();
    if (override) {
      resolvedUrl = override;
      return resolvedUrl;
    }

    const envUrl = API_BASE_URL;
    const envIsLocalDev = isLocalDevUrl(envUrl);

    // Hardcoded LAN/production URLs are probed too, not trusted blindly: DHCP can
    // reassign the host PC's address, and a stale .env IP must not dead-end every
    // request — the consent gate showed "Cannot reach the server" with no recovery.
    if (!envIsLocalDev) {
      const configuredWorks = await probeUrl(envUrl, 2000);
      if (configuredWorks) {
        resolvedUrl = envUrl;
        return resolvedUrl;
      }
      // Deliberately a log, not a warning. A build-time LAN address going stale is the *expected*
      // case this path exists for (DHCP moves the host PC), so it happens on every launch on a real
      // device — as a console.warn it surfaced in LogBox as if something were broken, every time,
      // while discovery was working exactly as designed. A warning is kept for the case where
      // discovery genuinely finds nothing.
      console.log('[Network] Configured API URL unreachable (' + envUrl + ') — looking for one that works…');
    }

    // A previously-discovered URL that still works beats re-scanning (covers the
    // case above where the cached LAN IP is newer than the stale .env value).
    const cachedUrl = await SecureStorage.getApiBaseUrl();
    const cachedNormalized = cachedUrl?.trim().replace(/\/+$/, '') ?? '';
    if (cachedNormalized && !isLocalDevUrl(cachedNormalized) && cachedNormalized !== envUrl) {
      const working = await probeUrl(cachedNormalized, 2000);
      if (working) {
        resolvedUrl = cachedNormalized;
        return resolvedUrl;
      }
      // Stale cache — clear it and continue probing
      await SecureStorage.setApiBaseUrl('');
    }

    // The env var (localhost) works on emulators — test it first
    if (envIsLocalDev) {
      const envWorks = await probeUrl(envUrl, 1500);
      if (envWorks) {
        resolvedUrl = envUrl;
        return resolvedUrl;
      }
    }

    // Env URL doesn't work (physical device, or stale LAN IP) — scan the LAN
    console.log('[Network] Env URL unreachable, scanning LAN for API server…');
    const deviceIp = await detectDeviceIp();
    const subnetPrefix = deviceIp ? subnetPrefixOf(deviceIp) : null;

    // Pass 1: prioritized shortlist (fast — gateway & common host addresses)
    const priority = buildPriorityCandidates(deviceIp, subnetPrefix);
    let found = await probeFirstReachable(priority, 1200);

    // Pass 2: full /24 sweep — the host PC may sit at any address in the subnet
    // (Docker publishes the API on 0.0.0.0, so every host interface answers)
    if (!found && subnetPrefix) {
      console.log('[Network] Priority probes missed, sweeping subnet ' + subnetPrefix + '.0/24…');
      const exclude = new Set(priority);
      found = await sweepSubnet(subnetPrefix, exclude);
    }

    if (found) {
      console.log(`[Network] Found API server at ${found}`);
      resolvedUrl = found;
      // Cache for next launch
      await SecureStorage.setApiBaseUrl(resolvedUrl);
      return resolvedUrl;
    }

    // Nothing found — fall back to env var (emulator default)
    console.warn('[Network] No reachable API server found on LAN. Using env URL:', envUrl);
    resolvedUrl = envUrl;
    return resolvedUrl;
  })();

  return resolvePromise;
}

/**
 * Force re-resolution of the API URL (e.g., after a network change).
 */
export function resetResolvedUrl(): void {
  resolvedUrl = null;
  resolvePromise = null;
}

/**
 * Probe a specific base URL for reachability without changing any state.
 *
 * Used by the "Test connection" affordance before an address is pinned, so a
 * typo (or a firewall rule) is caught while the user is still on the screen
 * rather than after saving and losing the API until they find the setting again.
 */
export async function testApiConnection(
  url: string,
  timeoutMs = 4000,
): Promise<{ok: boolean; message: string}> {
  const normalized = url?.trim().replace(/\/+$/, '') ?? '';
  if (!normalized) {
    return {ok: false, message: 'Enter a server address first.'};
  }
  const reachable = await probeUrl(normalized, timeoutMs);
  return reachable
    ? {ok: true, message: 'Server is reachable.'}
    : {
        ok: false,
        message:
          `Could not reach ${normalized}. Check the address, that the API is running, ` +
          'and that this device is on the same network (a firewall may block it).',
      };
}

/**
 * The stored server override, or null when it must not be honoured.
 *
 * Returns null — and clears the stored value — when the build does not allow a choice, or when
 * the stored address is not one this build was told to trust. The check runs on read as well as
 * on write because the value lives in device storage: it can survive an app upgrade from a dev
 * build, and nothing stops a debugger from writing to it directly.
 */
async function readServerOverride(): Promise<string | null> {
  if (!SERVER_OVERRIDE_ENABLED && !SERVER_CHOICE_ENABLED) return null;

  const stored = trimUrl(await SecureStorage.getApiBaseUrlOverride());
  if (!stored) return null;

  if (SERVER_OVERRIDE_ENABLED) return stored;
  if (ALLOWED_SERVER_OVERRIDES.includes(stored)) return stored;

  console.warn(
    '[Network] Ignoring a stored server address that is not allowed in this build:',
    stored,
  );
  await SecureStorage.setApiBaseUrlOverride('');
  return null;
}

/**
 * Persist a user-chosen API base URL (Settings → Connection). Pass null or an
 * empty string to clear the override and return to automatic discovery.
 *
 * Dev builds accept any address. A release build accepts only the servers listed in
 * EXPO_PUBLIC_ALT_SERVERS (see ALLOWED_SERVER_OVERRIDES) and rejects anything else.
 *
 * Clears the in-memory resolution so the next request picks up the change. The
 * caller must also rebuild the API client (resetApiClient) and re-point SignalR.
 */
export async function setApiBaseUrlOverride(url: string | null): Promise<void> {
  if (!SERVER_OVERRIDE_ENABLED && !SERVER_CHOICE_ENABLED) {
    throw new Error('This build uses a fixed server address; it cannot be repointed.');
  }

  const normalized = trimUrl(url ?? '');
  if (normalized && !SERVER_OVERRIDE_ENABLED && !ALLOWED_SERVER_OVERRIDES.includes(normalized)) {
    throw new Error('That server is not one this build is allowed to use.');
  }

  await SecureStorage.setApiBaseUrlOverride(normalized);
  resetResolvedUrl();
}


/**
 * Pings the health endpoint to check if the API is reachable.
 * Returns an object describing the result:
 *  - reachable: true  → server responded with 2xx
 *  - reachable: false → network error, timeout, or non-2xx status
 *  - message: human-readable description of what happened
 */
export async function checkApiReachability(timeoutMs = 5000): Promise<{reachable: boolean; message: string}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(getReadinessUrl(), {
      method: 'GET',
      signal: controller.signal,
      headers: {'Content-Type': 'application/json'},
    });
    clearTimeout(timer);

    if (res.ok) {
      return {reachable: true, message: 'Server is reachable.'};
    }

    // Server responded but with an error status
    if (res.status === 404) {
      return {reachable: false, message: 'The server is running but the API endpoint was not found. The backend may need to be restarted or updated.'};
    }
    return {reachable: false, message: `Server responded with status ${res.status}. Please try again later.`};
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {reachable: false, message: 'Connection timed out. The server may be unreachable.'};
    }
    // TypeError from fetch (network error, DNS failure, CORS, etc.)
    return {reachable: false, message: 'Cannot reach the server. Please check your internet connection and that the API server is running.'};
  }
}
