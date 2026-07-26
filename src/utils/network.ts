import {Platform} from 'react-native';

/**
 * Returns the default API base URL depending on the platform.
 * Android emulator uses 10.0.2.2 to reach the host machine's localhost.
 * iOS simulator and web use localhost.
 * Real Android devices need the actual IP configured via AsyncStorage.
 */
export function getDefaultBaseUrl(): string {
  return Platform.OS === 'android' ? 'http://10.0.2.2:5001' : 'http://localhost:5001';
}
