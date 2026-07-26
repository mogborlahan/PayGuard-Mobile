import AsyncStorageLib from '@react-native-async-storage/async-storage';

const KEYS = {
  AUTH_TOKEN: '@payguard/auth_token',
  REFRESH_TOKEN: '@payguard/refresh_token',
  USER_INFO: '@payguard/user_info',
  API_BASE_URL: '@payguard/api_base_url',
  THEME: '@payguard/theme',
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

  //  Device ID (persistent unique identifier for this device)
  async getOrCreateDeviceId(): Promise<string> {
    const key = '@payguard/device_id';
    let id = await AsyncStorageLib.getItem(key);
    if (!id) {
      // Generate a random identifier using Math.random + timestamp
      id = 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
      await AsyncStorageLib.setItem(key, id);
    }
    return id;
  },

  //  Clear all 
  async clearAll(): Promise<void> {
    const keys: string[] = [...Object.values(KEYS), '@payguard/device_id'];
    for (const key of keys) {
      await AsyncStorageLib.removeItem(key);
    }
  },
};
