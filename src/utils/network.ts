/**
 * PayGuard API base URL.
 *
 * Configured via the EXPO_PUBLIC_API_BASE_URL environment variable.
 * Set this in a .env file at the mobile app root, in eas.json build profiles,
 * or via EAS environment variables.
 *
 * Examples:
 *   Local Android emulator:  EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:5001
 *   Dev Tunnel (remote):     EXPO_PUBLIC_API_BASE_URL=https://zrm0cckl-5105.uks1.devtunnels.ms
 *   Production:              EXPO_PUBLIC_API_BASE_URL=https://api.payguard.com
 *
 * Expo inlines EXPO_PUBLIC_* vars at bundle time, so each build profile
 * can point at its own backend.
 */
const DEFAULT_API_BASE_URL = 'http://192.168.3.2:5001';

/** Resolved base URL: env var override (trailing slashes stripped) or default. */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') || DEFAULT_API_BASE_URL;

/**
 * Returns the configured API base URL.
 */
export function getDefaultBaseUrl(): string {
  return API_BASE_URL;
}
