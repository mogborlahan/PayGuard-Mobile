import {SecureStorage} from './storage';

/**
 * PayGuard API base URL.
 *
 * Expo inlines EXPO_PUBLIC_API_BASE_URL at build time. The default intentionally
 * uses the Android emulator host alias so local Android builds do not depend on a
 * machine-specific LAN address. Use an HTTPS tunnel or production URL for devices.
 */
const DEFAULT_API_BASE_URL = 'http://10.0.2.2:5001';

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

/** URL suitable for a lightweight health/readiness connectivity diagnostic. */
export function getReadinessUrl(url?: string): string {
  return `${url || API_BASE_URL}/api/health/ready`;
}

// ── LAN IP auto-detection ───────────────────────────────────────────────

/**
 * Check if the env var points to a local dev URL that physical devices
 * cannot reach (localhost, 10.0.2.2, etc.).
 */
function isLocalDevUrl(url: string): boolean {
  return LOCAL_DEV_URLS.some(local => url.startsWith(local));
}

/** Quick health-check probe. Returns true if the URL responds with 2xx. */
async function probeUrl(url: string, timeoutMs = 2000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(getReadinessUrl(url), {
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
 *  1. If a non-local env var is set (production/staging/tunnel), use it.
 *  2. If the env var is a local dev URL (localhost/10.0.2.2):
 *     a. Check SecureStorage for a previously-detected LAN URL that still works.
 *     b. Probe a prioritized shortlist (gateway, common Docker hosts, …).
 *     c. Sweep the device's full /24 subnet — finds the host PC at ANY address.
 *     d. Fall back to the env var (emulator will work with 10.0.2.2).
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
    const envUrl = API_BASE_URL;

    // If the env var is NOT a local dev URL, use it directly
    // (production, staging, tunnel — these are reachable from any device)
    if (!isLocalDevUrl(envUrl)) {
      resolvedUrl = envUrl;
      return resolvedUrl;
    }

    // Local dev mode: try cached URL first
    const cachedUrl = await SecureStorage.getApiBaseUrl();
    if (cachedUrl && !isLocalDevUrl(cachedUrl)) {
      const working = await probeUrl(cachedUrl, 2000);
      if (working) {
        resolvedUrl = cachedUrl;
        return resolvedUrl;
      }
      // Stale cache — clear it and continue probing
      await SecureStorage.setApiBaseUrl('');
    }

    // The env var (localhost) works on emulators — test it first
    const envWorks = await probeUrl(envUrl, 1500);
    if (envWorks) {
      resolvedUrl = envUrl;
      return resolvedUrl;
    }

    // Env var doesn't work (physical device) — scan the LAN for the API server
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
