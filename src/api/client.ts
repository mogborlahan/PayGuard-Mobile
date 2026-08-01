import axios, {
  AxiosInstance,
  AxiosError,
  InternalAxiosRequestConfig,
} from 'axios';
import {SecureStorage} from '../utils/storage';
import {getDefaultBaseUrl} from '../utils/network';

let apiClient: AxiosInstance | null = null;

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

function updateLockdownStatus(status: LockdownStatus) {
  globalLockdownStatus = status;
  lockdownListeners.forEach(l => l(status));
}

/** Build a human-readable message from an Axios/API error */
export function getErrorMessage(error: any): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as any;
    return data?.error || data?.message || error.message || 'An error occurred';
  }
  return error?.message || 'An unexpected error occurred';
}

/** Extract a normalized ApiError from any error shape */
export function parseApiError(error: any): ApiError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as any;
    const errorCode = data?.errorCode;
    const rawMessage =
      data?.message ||
      data?.error ||
      data?.title ||
      error.message ||
      'An unexpected error occurred';
    const retryable = data?.retryable ?? false;
    const correlationId = data?.correlationId;
    const nextAction = data?.nextAction;

    return {
      message: rawMessage,
      errorCode,
      retryable,
      correlationId,
      nextAction,
      isLockdown: false,
      status,
    };
  }
  return {
    message: error?.message || 'An unexpected error occurred',
    retryable: false,
    isLockdown: false,
  };
}

export async function getApiClient(): Promise<AxiosInstance> {
  if (apiClient) return apiClient;

  const storedUrl = await SecureStorage.getApiBaseUrl();
  const baseUrl = storedUrl || getDefaultBaseUrl();

  apiClient = axios.create({
    baseURL: baseUrl,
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

      // ── Token refresh on 401 ──
      if (error.response?.status === 401 && !originalRequest._retry) {
        originalRequest._retry = true;

        try {
          const refreshToken = await SecureStorage.getRefreshToken();
          if (!refreshToken) {
            await SecureStorage.clearAll();
            return Promise.reject(error);
          }

          const baseUrl = await SecureStorage.getApiBaseUrl() || getDefaultBaseUrl();
          const refreshRes = await axios.post(`${baseUrl}/api/v1/auth/refresh`, {
            refreshToken,
          });

          // Backend serializes AuthResponse as camelCase: { accessToken, refreshToken, ... }.
          // Accept both `accessToken` and a legacy `token` alias to stay robust.
          const {accessToken, token: legacyToken, refreshToken: newRefresh} = refreshRes.data;
          const token = accessToken || legacyToken;
          if (!token) {
            await SecureStorage.clearAll();
            return Promise.reject(error);
          }
          await SecureStorage.setAuthToken(token);
          await SecureStorage.setRefreshToken(newRefresh);

          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${token}`;
          }
          return apiClient!(originalRequest);
        } catch {
          await SecureStorage.clearAll();
          return Promise.reject(error);
        }
      }

      return Promise.reject(error);
    },
  );

  return apiClient;
}

export async function resetApiClient(): Promise<void> {
  apiClient = null;
}
