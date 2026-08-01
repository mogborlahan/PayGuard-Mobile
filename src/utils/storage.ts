import AsyncStorageLib from '@react-native-async-storage/async-storage';

const KEYS = {
  AUTH_TOKEN: '@payguard/auth_token',
  REFRESH_TOKEN: '@payguard/refresh_token',
  USER_INFO: '@payguard/user_info',
  API_BASE_URL: '@payguard/api_base_url',
  THEME: '@payguard/theme',
  ACTIVE_ROLE: '@payguard/active_role',
  DEVICE_ID: '@payguard/device_id',
  REG_TOKEN: '@payguard/reg_token',
} as const;

export const SecureStorage = {
  //  Auth tokens 
  async getAuthToken(): Promise<string | null> {
    return AsyncStorageLib.getItem(KEYS.AUTH_TOKEN);
  },
  async setAuthToken(token: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.AUTH_TOKEN, token);
  },
  async getRefreshToken(): Promise<string | null> {
    return AsyncStorageLib.getItem(KEYS.REFRESH_TOKEN);
  },
  async setRefreshToken(token: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.REFRESH_TOKEN, token);
  },

  //  User info 
  async getUserInfo(): Promise<any | null> {
    const data = await AsyncStorageLib.getItem(KEYS.USER_INFO);
    return data ? JSON.parse(data) : null;
  },
  async setUserInfo(user: any): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.USER_INFO, JSON.stringify(user));
  },

  //  Preferences 
  async getApiBaseUrl(): Promise<string | null> {
    return AsyncStorageLib.getItem(KEYS.API_BASE_URL);
  },
  async setApiBaseUrl(url: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.API_BASE_URL, url);
  },
  async getTheme(): Promise<'light' | 'dark'> {
    return (await AsyncStorageLib.getItem(KEYS.THEME)) as 'light' | 'dark' || 'dark';
  },
  async setTheme(theme: 'light' | 'dark'): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.THEME, theme);
  },

  //  Active Role 
  async getActiveRole(): Promise<'Buyer' | 'Seller' | null> {
    return (await AsyncStorageLib.getItem(KEYS.ACTIVE_ROLE)) as 'Buyer' | 'Seller' | null;
  },
  async setActiveRole(role: 'Buyer' | 'Seller'): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.ACTIVE_ROLE, role);
  },

  //  Registration Token (for multi-step registration persistence)
  async getRegToken(): Promise<string | null> {
    return AsyncStorageLib.getItem(KEYS.REG_TOKEN);
  },
  async setRegToken(token: string): Promise<void> {
    await AsyncStorageLib.setItem(KEYS.REG_TOKEN, token);
  },
  async clearRegToken(): Promise<void> {
    await AsyncStorageLib.removeItem(KEYS.REG_TOKEN);
  },

  //  Device ID (persistent unique identifier for this device)
  async getOrCreateDeviceId(): Promise<string> {
    let id = await AsyncStorageLib.getItem(KEYS.DEVICE_ID);
    if (!id) {
      id = 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
      await AsyncStorageLib.setItem(KEYS.DEVICE_ID, id);
    }
    return id;
  },

  //  Clear all auth data 
  // Preserves DEVICE_ID plus device-level prefs (API_BASE_URL, THEME) so the backend
  // device binding (AuthService: "bound to another device") still matches on the next
  // login — wiping the device id on logout made re-login impossible from the same device.
  async clearAll(): Promise<void> {
    const authKeys: string[] = [
      KEYS.AUTH_TOKEN,
      KEYS.REFRESH_TOKEN,
      KEYS.USER_INFO,
      KEYS.ACTIVE_ROLE,
      KEYS.REG_TOKEN,
    ];
    for (const key of authKeys) {
      await AsyncStorageLib.removeItem(key);
    }
  },
};
