import AsyncStorageLib from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

// Keys used with expo-secure-store MUST be alphanumeric (dots, hyphens, underscores
// allowed). The `@` symbol is rejected by both iOS Keychain and Android
// EncryptedSharedPreferences — using it causes a runtime crash on every SecureStore
// call, which silently kills the axios request interceptor and blocks ALL API calls
// (including anonymous endpoints like /consent/current).
// Keys used with AsyncStorage can use any string, but we keep them consistent.
const KEYS = {
  // SecureStore-backed (no special characters allowed)
  AUTH_TOKEN: 'payguard.auth_token',
  REFRESH_TOKEN: 'payguard.refresh_token',
  USER_INFO: 'payguard.user_info',
  ACTIVE_ROLE: 'payguard.active_role',
  REG_TOKEN: 'payguard.reg_token',
  // AsyncStorage-backed (any string works, but kept consistent)
  API_BASE_URL: 'payguard.api_base_url',
  API_BASE_URL_OVERRIDE: 'payguard.api_base_url_override',
  THEME: 'payguard.theme',
  DEVICE_ID: 'payguard.device_id',
} as const;

export const SecureStorage = {
  // ── Auth tokens (encrypted via expo-secure-store) ──────────────
  // expo-secure-store uses iOS Keychain / Android EncryptedSharedPreferences,
  // making tokens unreadable even on rooted/jailbroken devices.
  async getAuthToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEYS.AUTH_TOKEN);
  },
  async setAuthToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(KEYS.AUTH_TOKEN, token);
  },
  async getRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEYS.REFRESH_TOKEN);
  },
  async setRefreshToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(KEYS.REFRESH_TOKEN, token);
  },

  // ── User info (encrypted — contains PII) ──────────────────────
  async getUserInfo(): Promise<any | null> {
    const data = await SecureStore.getItemAsync(KEYS.USER_INFO);
    return data ? JSON.parse(data) : null;
  },
  async setUserInfo(user: any): Promise<void> {
    await SecureStore.setItemAsync(KEYS.USER_INFO, JSON.stringify(user));
  },

  // ── Preferences (plain AsyncStorage — non-sensitive) ───────────
  async getApiBaseUrl(): Promise<string | null> {
    return AsyncStorageLib.getItem(KEYS.API_BASE_URL);
  },
  async setApiBaseUrl(url: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.API_BASE_URL, url);
  },

  // ── Manual API URL override (Settings → Connection) ────────────
  // A device-level URL the user typed in. Stored separately from API_BASE_URL
  // (the auto-discovered cache) so LAN discovery can never overwrite an explicit
  // choice. Empty string means "use automatic discovery".
  async getApiBaseUrlOverride(): Promise<string | null> {
    const url = await AsyncStorageLib.getItem(KEYS.API_BASE_URL_OVERRIDE);
    return url || null;
  },
  async setApiBaseUrlOverride(url: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.API_BASE_URL_OVERRIDE, url);
  },
  async getTheme(): Promise<'light' | 'dark'> {
    return (await AsyncStorageLib.getItem(KEYS.THEME)) as 'light' | 'dark' || 'dark';
  },
  async setTheme(theme: 'light' | 'dark'): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.THEME, theme);
  },

  // ── Active Role (encrypted — affects authorization) ────────────
  async getActiveRole(): Promise<'Buyer' | 'Seller' | null> {
    return (await SecureStore.getItemAsync(KEYS.ACTIVE_ROLE)) as 'Buyer' | 'Seller' | null;
  },
  async setActiveRole(role: 'Buyer' | 'Seller'): Promise<void> {
    await SecureStore.setItemAsync(KEYS.ACTIVE_ROLE, role);
  },

  // ── Registration Token (encrypted — multi-step registration) ───
  async getRegToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEYS.REG_TOKEN);
  },
  async setRegToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(KEYS.REG_TOKEN, token);
  },
  async clearRegToken(): Promise<void> {
    await SecureStore.deleteItemAsync(KEYS.REG_TOKEN);
  },

  // ── Device ID (plain AsyncStorage — non-sensitive identifier) ──
  async getOrCreateDeviceId(): Promise<string> {
    let id = await AsyncStorageLib.getItem(KEYS.DEVICE_ID);
    if (!id) {
      id = 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
      await AsyncStorageLib.setItem(KEYS.DEVICE_ID, id);
    }
    return id;
  },

  // ── Clear all auth data ────────────────────────────────────────
  // Preserves DEVICE_ID plus device-level prefs (API_BASE_URL, API_BASE_URL_OVERRIDE,
  // THEME) so the backend
  // device binding (AuthService: "bound to another device") still matches on the next
  // login — wiping the device id on logout made re-login impossible from the same device.
  async clearAll(): Promise<void> {
    const secureKeys: string[] = [
      KEYS.AUTH_TOKEN,
      KEYS.REFRESH_TOKEN,
      KEYS.USER_INFO,
      KEYS.ACTIVE_ROLE,
      KEYS.REG_TOKEN,
    ];
    for (const key of secureKeys) {
      await SecureStore.deleteItemAsync(key);
    }
  },
};
