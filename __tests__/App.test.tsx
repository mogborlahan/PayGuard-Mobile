/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

// Mock native modules that aren't available in the test environment
jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn().mockResolvedValue({isConnected: true, isInternetReachable: true}),
  addEventListener: jest.fn().mockReturnValue(jest.fn()),
}));

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
