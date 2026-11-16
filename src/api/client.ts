import axios, {
  AxiosInstance,
  AxiosError,
  InternalAxiosRequestConfig,
} from 'axios';
import {SecureStorage} from '../utils/storage';
import {getDefaultBaseUrl, resolveApiBaseUrl} from '../utils/network';
import {reportError} from '../services/errorReporter';

let apiClient: AxiosInstance | null = null;
let resolvedBaseUrl: string | null = null;

// ── Auth-expired signaling ──────────────────────────────────────────────
// When a 401 cannot be recovered (no refresh token, refresh rejected, or the
// refresh itself failed), the client clears SecureStorage but the AuthContext
// `user` state would otherwise stay set — leaving the app in a "logged in but
// every request 401s" zombie session (e.g. the BVN verify 401). AuthContext
// subscribes here and forces a real logout so the user is taken back to login.
type AuthExpiredListener = () => void;
const authExpiredListeners = new Set<AuthExpiredListener>();

export function onAuthExpired(listener: AuthExpiredListener): () => void {
  authExpiredListeners.add(listener);
  return () => authExpiredListeners.delete(listener);
}

function notifyAuthExpired() {
  authExpiredListeners.forEach(listener => {
    try { listener(); } catch {}
  });
}

// Single-flight token refresh: concurrent 401s share ONE refresh call. The backend
// rotates the refresh token on every use and treats a repeated token as possible
// theft (revoking ALL sessions — reuse detection), so two in-flight requests must
// never refresh independently with the same token. Rotation also now invalidates
// the previous access token immediately, which makes concurrent 401s more likely.
let refreshInFlight: Promise<boolean> | null = null;

// ── Enhanced Error Types (from .RN ErrorCatalog integration) ───────────

/** Standardized error from PayGuard's ExceptionHandlingMiddleware / ErrorCatalog */
export interface ApiError {
  message: string;
  errorCode?: string;
  retryable: boolean;
  correlationId?: string;
  nextAction?: string;
  /** True if the error indicates system lockdown */
  isLockdown: boolean;
  /** HTTP status code */
  status?: number;
}

/** Lockdown status for UI components */
export interface LockdownStatus {
  active: boolean;
  aspects: string[];
  message?: string;
  /** True when the server reports a global lockdown (every restricted area). */
  global?: boolean;
}

export let globalLockdownStatus: LockdownStatus = {
  active: false,
  aspects: [],
};

type LockdownListener = (status: LockdownStatus) => void;
const lockdownListeners = new Set<LockdownListener>();

export function onLockdownChange(listener: LockdownListener): () => void {
  lockdownListeners.add(listener);
  return () => lockdownListeners.delete(listener);
}

/**
 * How long a lockdown stays on screen without fresh evidence.
 *
 * The authoritative clearing path is the status poll ({@link refreshLockdownStatus}),
 * which runs on a shorter interval than this. This TTL only covers the case where that
 * poll cannot run at all (offline, backgrounded), so a killed lockdown cannot leave the
 * banner up forever. Note that a *successful unrelated request* deliberately does NOT
 * clear the flag: an app that is serving must still be able to say "this screen is
 * restricted", and clearing on any 2xx made the banner flicker away seconds after the
 * poll reported a real lockdown.
 */
export const LOCKDOWN_TTL_MS = 120_000;

/**
 * How often the banner re-checks the server's lockdown state. Enforcement changes are
 * rare, so this is deliberately slow — it exists so a lifted lockdown disappears without
 * the user having to trigger a failing request.
 */
export const LOCKDOWN_POLL_MS = 60_000;

let lockdownExpiry: ReturnType<typeof setTimeout> | null = null;

function clearLockdownExpiry() {
  if (lockdownExpiry) {
    clearTimeout(lockdownExpiry);
    lockdownExpiry = null;
  }
}

function updateLockdownStatus(status: LockdownStatus) {
  clearLockdownExpiry();
  globalLockdownStatus = status;
  lockdownListeners.forEach(l => l(status));

  if (status.active) {
    lockdownExpiry = setTimeout(() => {
      lockdownExpiry = null;
      updateLockdownStatus({active: false, aspects: []});
    }, LOCKDOWN_TTL_MS);
    // Node (tests) keeps the event loop alive for pending timers; RN does not.
    (lockdownExpiry as unknown as {unref?: () => void}).unref?.();
  }
}

/**
 * Dismisses the lockdown banner and the global status behind it, so the banner
 * does not reappear the next time the component mounts.
 */
export function dismissLockdown() {
  updateLockdownStatus({active: false, aspects: []});
}

/**
 * Whether this environment serves mock endpoints, per the server's
 * `GET /api/v1/mockcapability/status`. Defaults to false: a client that has not asked
 * the server yet must render no mock controls.
 *
 * This is a capability, not an authorisation check. The server's `[MockOnly]` filter is
 * the security control; this is the UI half, and the safe direction for the UI half to
 * fail is "hide everything". So an unreachable endpoint, a non-OK status, a malformed
 * body or a missing field all leave this false.
 */
let mockCapabilityEnabled = false;
const mockCapabilityListeners = new Set<(enabled: boolean) => void>();

export function isMockCapabilityEnabled(): boolean {
  return mockCapabilityEnabled;
}

export function setMockCapabilityEnabled(enabled: boolean): void {
  const next = enabled === true;
  if (next === mockCapabilityEnabled) return;
  mockCapabilityEnabled = next;
  mockCapabilityListeners.forEach(l => l(next));
}

/**
 * Subscribes to capability changes so a screen rendered before the probe resolved
 * re-renders once it has. Returns the unsubscribe function.
 */
export function onMockCapabilityChange(listener: (enabled: boolean) => void): () => void {
  mockCapabilityListeners.add(listener);
  return () => {
    mockCapabilityListeners.delete(listener);
  };
}

/**
 * Resolves the mock capability from the server.
 *
 * Deliberately uses bare axios rather than the shared client, for the same reason as
 * {@link fetchLockdownStatus}: the shared response interceptor clears auth state on a
 * 401, and this must be callable before a session exists — it gates the login screen's
 * descendants, and a capability probe must never be the thing that logs a user out.
 */
export async function fetchMockCapability(): Promise<boolean> {
  try {
    const baseUrl = await resolveApiBaseUrl();
    const res = await axios.get(`${baseUrl}/api/v1/mockcapability/status`, {
      timeout: 8_000,
      headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'},
    });

    const data = res?.data;
    // Never infer "mock is available" from something that isn't the status payload.
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    return data.enabled === true;
  } catch {
    return false;
  }
}

/**
 * Fetches the capability and publishes it. Returns the resolved value so the caller can
 * await it before its first render and avoid a frame of mock controls appearing.
 */
export async function refreshMockCapability(): Promise<boolean> {
  const enabled = await fetchMockCapability();
  setMockCapabilityEnabled(enabled);
  return enabled;
}

/**
 * Reads the server's lockdown state from `GET /api/v1/system/lockdown`.
 * Returns null when it cannot be determined — an unreachable status endpoint proves
 * nothing, so the caller keeps whatever state it already has.
 *
 * Deliberately uses bare axios rather than the shared client: the shared response
 * interceptor clears the lockdown flag on every 2xx, which would flicker the banner
 * on every poll while a lockdown is in force.
 */
export async function fetchLockdownStatus(): Promise<LockdownStatus | null> {
  try {
    const baseUrl = await resolveApiBaseUrl();
    const res = await axios.get(`${baseUrl}/api/v1/system/lockdown`, {
      timeout: 8_000,
      // A server that predates this endpoint answers with its SPA fallback, and that
      // HTML is cacheable — a cached copy would then be read as "no lockdown" on every
      // poll. Ask for JSON and bypass any stored response.
      headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'},
    });

    const data = res?.data;
    // Never infer "not locked down" from something that isn't the status payload.
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return null;
    }

    const aspects: string[] = Array.isArray(data.aspects) ? data.aspects : [];
    return {
      active: Boolean(data.active),
      aspects,
      global: Boolean(data.global),
      message: typeof data.message === 'string' ? data.message : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Refreshes the global lockdown state from the server and notifies listeners.
 * This is the authoritative path — the 503 inference in the response interceptor only
 * ever learns that a lockdown exists, never that it was lifted.
 */
export async function refreshLockdownStatus(): Promise<LockdownStatus | null> {
  const status = await fetchLockdownStatus();
  if (!status) return null;

  if (!status.active) {
    updateLockdownStatus({active: false, aspects: []});
    return status;
  }

  updateLockdownStatus({
    active: true,
    aspects: status.aspects.length > 0 ? status.aspects : ['system'],
    global: status.global,
    message: status.global
      ? 'PayGuard is in global lockdown: most operations are temporarily unavailable.'
      : `Lockdown active: ${status.aspects.join(', ')}`,
  });
  return status;
}

/**
 * Flatten ASP.NET ValidationProblemDetails (`errors` dict) into a single
 * human-readable message: "FieldName: first error". Falls back to the caller's
 * own error-reader when the payload isn't a ValidationProblemDetails.
 * Returns null when there is nothing to pull from `errors`.
 */
function getValidationErrorsMessage(data: any): string | null {
  const errors = data?.errors;
  if (!errors || typeof errors !== 'object') return null;

  const entries = Object.entries(errors as Record<string, unknown>);
  if (entries.length === 0) return null;

  const parts = entries.slice(0, 3).map(([field, messages]) => {
    const msg = Array.isArray(messages) ? messages[0] : String(messages ?? '');
    return msg ? `${field}: ${msg}` : field;
  });
  return parts.join('; ');
}

/** Build a human-readable message from an Axios/API error */
export function getErrorMessage(error: any): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as any;
    return (
      data?.error ||
      data?.message ||
      getValidationErrorsMessage(data) ||
      error.message ||
      'An error occurred'
    );
  }
  return error?.message || 'An unexpected error occurred';
}

function formatDetailedUserError(raw: string, nextAction?: string): string {
  let cleaned = (raw || '').trim();
  if (/what happened:/i.test(cleaned)) {
    const lines = cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let what = '';
    let why = '';
    let action = '';
    for (const line of lines) {
      if (/^what happened:/i.test(line)) what = line.replace(/^what happened:\s*/i, '').trim();
      else if (/^why it happened:/i.test(line)) why = line.replace(/^why it happened:\s*/i, '').trim();
      else if (/^action:/i.test(line)) action = line.replace(/^action:\s*/i, '').trim();
    }
    const ensureDot = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
    const parts: string[] = [];
    if (why) parts.push(ensureDot(why));
    else if (what) parts.push(ensureDot(what));
    if (action && !parts.some(p => p.toLowerCase().includes(action.toLowerCase()))) {
      parts.push(ensureDot(action));
    }
    if (parts.length > 0) cleaned = parts.join(' ');
  }
  const trimmedAction = nextAction?.trim();
  if (trimmedAction && !cleaned.toLowerCase().includes(trimmedAction.toLowerCase())) {
    const base = /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
    const act = /[.!?]$/.test(trimmedAction) ? trimmedAction : `${trimmedAction}.`;
    return `${base} ${act}`;
  }
  return cleaned || 'An unexpected error occurred. Please try again.';
}

/** Extract a normalized ApiError from any error shape */
export function parseApiError(error: any): ApiError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as any;
    const errorCode = data?.errorCode;
    const nextAction = data?.nextAction;
    if (!error.response) {
      const target = resolvedBaseUrl ? ` (${resolvedBaseUrl})` : '';
      return {
        message: `Could not reach the PayGuard server${target}. Check your connection or server URL and try again.`,
        errorCode,
        retryable: true,
        correlationId: data?.correlationId,
        nextAction,
        isLockdown: false,
      };
    }
    const rawMessage =
      data?.message ||
      data?.error ||
      data?.title ||
      getValidationErrorsMessage(data) ||
      error.message ||
      'An unexpected error occurred';
    const retryable = data?.retryable ?? false;
    const correlationId = data?.correlationId;

    return {
      message: formatDetailedUserError(rawMessage, nextAction),
      errorCode,
      retryable,
      correlationId,
      nextAction,
      isLockdown: false,
      status,
    };
  }
  return {
    message: formatDetailedUserError(error?.message || 'An unexpected error occurred'),
    retryable: false,
    isLockdown: false,
  };
}

export async function getApiClient(): Promise<AxiosInstance> {
  if (apiClient) return apiClient;

  // Resolve the best API URL (probes LAN for physical devices, uses env var for emulators).
  resolvedBaseUrl = await resolveApiBaseUrl();

  apiClient = axios.create({
    baseURL: resolvedBaseUrl,
    timeout: 30000,
    headers: {'Content-Type': 'application/json'},
  });

  //  Request interceptor: attach JWT
  apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
    const token = await SecureStorage.getAuthToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  //  Response interceptor: handle 401 with refresh + ErrorCatalog parsing + lockdown detection
  apiClient.interceptors.response.use(
    response => response,
    async (error: AxiosError) => {
      const originalRequest = error.config as InternalAxiosRequestConfig & {_retry?: boolean};

      // ── Lockdown detection ──
      const status = error.response?.status;
      const data = error.response?.data as any;
      const errorCode = data?.errorCode;
      const rawMessage =
        data?.message ||
        data?.error ||
        data?.title ||
        error.message ||
        '';

      const isLockdown =
        status === 503 &&
        (errorCode === 'SERVICE_UNAVAILABLE' ||
         errorCode === 'LOCKDOWN' ||
         rawMessage.toLowerCase().includes('lockdown') ||
         rawMessage.toLowerCase().includes('temporarily unavailable'));

      if (isLockdown) {
        updateLockdownStatus({
          active: true,
          aspects: ['system'],
          message: rawMessage,
        });
      }

      // ── Mobile-side network failures (no HTTP response) ──
      // Genuine device-side errors (DNS, offline, timeout, TLS) never reach the
      // server's logging pipeline — report them so they surface in Error Events.
      if (!error.response) {
        reportError(error, 'api-network');
      }

      // ── Token refresh on 401 (single-flight) ──
      if (error.response?.status === 401 && !originalRequest._retry) {
        originalRequest._retry = true;

        try {
          // Join the in-flight refresh if one exists (another request already
          // started it); otherwise start one. Either way every waiter retries
          // with the single freshly-rotated token.
          if (!refreshInFlight) {
            refreshInFlight = performTokenRefresh().finally(() => {
              refreshInFlight = null;
            });
          }
          const refreshed = await refreshInFlight;
          if (!refreshed) {
            await SecureStorage.clearAll();
            notifyAuthExpired();
            return Promise.reject(error);
          }

          const token = await SecureStorage.getAuthToken();
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${token}`;
          }
          return apiClient!(originalRequest);
        } catch {
          await SecureStorage.clearAll();
          notifyAuthExpired();
          return Promise.reject(error);
        }
      }

      return Promise.reject(error);
    },
  );

  return apiClient;
}

/**
 * Rotates the access token via POST /auth/refresh and persists the new pair to
 * SecureStorage. Returns true when a usable access token was stored. Called at
 * most one-at-a-time via the single-flight guard in the response interceptor.
 */
async function performTokenRefresh(): Promise<boolean> {
  const refreshToken = await SecureStorage.getRefreshToken();
  if (!refreshToken) return false;

  // Use the resolved URL (cached from getApiClient) or fall back to env var
  const baseUrl = resolvedBaseUrl || getDefaultBaseUrl();
  const refreshRes = await axios.post(`${baseUrl}/api/v1/auth/refresh`, {
    refreshToken,
  });

  // Backend serializes AuthResponse as camelCase: { accessToken, refreshToken, ... }.
  // Accept both `accessToken` and a legacy `token` alias to stay robust.
  const {accessToken, token: legacyToken, refreshToken: newRefresh} = refreshRes.data;
  const token = accessToken || legacyToken;
  if (!token) return false;

  await SecureStorage.setAuthToken(token);
  await SecureStorage.setRefreshToken(newRefresh);
  return true;
}

export async function resetApiClient(): Promise<void> {
  apiClient = null;
  resolvedBaseUrl = null;
}
