import axios, {
  AxiosInstance,
  AxiosError,
  InternalAxiosRequestConfig,
} from 'axios';
import {SecureStorage} from '../utils/storage';
import {getDefaultBaseUrl} from '../utils/network';

let apiClient: AxiosInstance | null = null;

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

  //  Response interceptor: handle 401 with refresh 
  apiClient.interceptors.response.use(
    response => response,
    async (error: AxiosError) => {
      const originalRequest = error.config as InternalAxiosRequestConfig & {_retry?: boolean};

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

          const {token, refreshToken: newRefresh} = refreshRes.data;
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

//  Helper to extract error message 
export function getErrorMessage(error: any): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as any;
    return data?.error || data?.message || error.message || 'An error occurred';
  }
  return error?.message || 'An unexpected error occurred';
}
