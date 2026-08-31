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

/**
 * Quick health-check probe. Returns true if the URL responds with 2xx.
 */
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
 * Generate candidate LAN IPs to probe. Tries common gateway patterns:
 *  - The device's own IP with port 5001 (for same-subnet hosts)
 *  - Common local gateway ranges (192.168.x.1, 10.0.x.1)
 *  - Well-known Docker Desktop host IPs on different platforms
 */
async function generateCandidateUrls(port = 5001): Promise<string[]> {
  const candidates: string[] = [];

  // Try to get the device's own IP from a public endpoint
  // (We use a lightweight STUN-like approach via fetch)
  try {
    // Use the RTCPeerConnection trick to discover the local IP
    // This works on both Android and iOS in React Native
    const pc = new (global as any).RTCPeerConnection({iceServers: []});
    if (pc) {
      const iceGathering = new Promise<string | null>((resolve) => {
        const timeout = setTimeout(() => resolve(null), 1500);
        pc.onicecandidate = (event: any) => {
          if (!event.candidate) {
            clearTimeout(timeout);
            resolve(null);
            return;
          }
          const candidate = event.candidate.candidate || '';
          const match = candidate.match(/(\d+\.\d+\.\d+\.\d+)/);
          if (match) {
            clearTimeout(timeout);
            resolve(match[1]);
          }
        };
      });
      // Start gathering
      const dc = pc.createDataChannel('probe');
      pc.createOffer().then((offer: any) => pc.setLocalDescription(offer));
      const deviceIp = await iceGathering;
      pc.close();

      if (deviceIp && !deviceIp.startsWith('0.') && !deviceIp.startsWith('169.254.')) {
        // Extract the subnet prefix (e.g., 192.168.1.x -> 192.168.1)
        const parts = deviceIp.split('.');
        const subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;

        // Try common host IPs in the same subnet
        candidates.push(`http://${deviceIp}:${port}`); // The device itself
        candidates.push(`http://${subnet}.1:${port}`);   // Typical gateway
        candidates.push(`http://${subnet}.100:${port}`); // Common Docker host
        candidates.push(`http://${subnet}.101:${port}`);
        candidates.push(`http://${subnet}.102:${port}`);
        candidates.push(`http://${subnet}.150:${port}`);
        candidates.push(`http://${subnet}.200:${port}`);
      }
    }
  } catch {
    // RTCPeerConnection not available or failed — fall back to static list
  }

  // Add well-known fallback IPs for common setups
  candidates.push('http://192.168.1.1:5001');
  candidates.push('http://192.168.0.1:5001');
  candidates.push('http://10.0.0.1:5001');
  candidates.push('http://10.0.0.2:5001');
  candidates.push('http://172.17.0.1:5001'); // Docker bridge
  candidates.push('http://172.18.0.1:5001');
  candidates.push('http://10.255.255.1:5001'); // Docker for Windows host

  // Deduplicate
  return [...new Set(candidates)];
}

/**
 * Resolves the best API base URL at runtime.
 *
 * Strategy:
 *  1. If a non-local env var is set (production/staging/tunnel), use it.
 *  2. If the env var is a local dev URL (localhost/10.0.2.2):
 *     a. Check AsyncStorage for a previously-detected LAN URL that still works.
 *     b. If no cache or stale, probe candidate LAN IPs to find the host.
 *     c. Cache the working URL for next launch.
 *  3. Fall back to the env var (emulator will work with localhost).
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

    // Env var doesn't work (physical device) — probe LAN IPs
    console.log('[Network] Env URL unreachable, scanning LAN for API server…');
    const candidates = await generateCandidateUrls();

    // Probe candidates in parallel, take the first winner
    const results = await Promise.allSettled(
      candidates.map(async (url) => {
        const ok = await probeUrl(url, 1500);
        return ok ? url : null;
      })
    );

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) {
        console.log(`[Network] Found API server at ${result.value}`);
        resolvedUrl = result.value;
        // Cache for next launch
        await SecureStorage.setApiBaseUrl(resolvedUrl);
        return resolvedUrl;
      }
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
