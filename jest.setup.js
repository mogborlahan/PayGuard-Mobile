/* eslint-env jest */
/**
 * Jest setup for the Expo test environment.
 * AsyncStorage is a native module and must be mocked in tests.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
