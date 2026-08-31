/* eslint-env jest */
/**
 * Jest setup for the Expo test environment.
 * Native modules must be mocked in tests.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// expo-secure-store uses iOS Keychain / Android EncryptedSharedPreferences.
// Provide an in-memory mock so tests never hit native code.
jest.mock('expo-secure-store', () => {
  const mockStore = new Map();
  return {
    getItemAsync: jest.fn((key) => Promise.resolve(mockStore.get(key) ?? null)),
    setItemAsync: jest.fn((key, value) => { mockStore.set(key, value); return Promise.resolve(); }),
    deleteItemAsync: jest.fn((key) => { mockStore.delete(key); return Promise.resolve(); }),
  };
});
