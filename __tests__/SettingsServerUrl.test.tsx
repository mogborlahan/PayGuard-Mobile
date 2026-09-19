/**
 * @format
 *
 * The Connection editor pins the API server address on the device — the recovery
 * path for a host whose LAN IP moved (DHCP) or is unreachable via automatic
 * discovery. These tests cover prefill, the reachability gate before saving,
 * the explicit connection test, invalid input, and clearing back to automatic.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import SettingsScreen from '../src/screens/settings/SettingsScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: {firstName: 'Test', lastName: 'User', email: 'test@example.com', kycStatus: 'Verified'},
    logout: jest.fn(),
  }),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn()}),
}));

jest.mock('../src/context/SignalRContext', () => ({
  useSignalR: () => ({reconnect: jest.fn().mockResolvedValue(undefined)}),
}));

jest.mock('../src/api/client', () => ({
  resetApiClient: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/utils/storage', () => ({
  SecureStorage: {
    getApiBaseUrlOverride: jest.fn().mockResolvedValue(null),
    // ThemeProvider reads/writes the persisted theme on mount.
    getTheme: jest.fn().mockResolvedValue('dark'),
    setTheme: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../src/utils/network', () => ({
  // The editor only renders when overrides are honoured (dev builds).
  SERVER_OVERRIDE_ENABLED: true,
  SERVER_CHOICE_ENABLED: false,
  getSelectableServers: jest.fn(() => []),
  getDefaultBaseUrl: jest.fn(() => 'http://10.0.2.2:5001'),
  resolveApiBaseUrl: jest.fn().mockResolvedValue('http://10.0.2.2:5001'),
  setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  testApiConnection: jest.fn(),
}));

const {SecureStorage} = require('../src/utils/storage') as any;
const {
  setApiBaseUrlOverride,
  resolveApiBaseUrl,
  testApiConnection,
} = require('../src/utils/network') as any;
const {resetApiClient} = require('../src/api/client') as any;

const OVERRIDE_URL = 'http://10.0.0.9:5001';
const REACHABLE = {ok: true, message: 'Server is reachable.'};
const UNREACHABLE = {ok: false, message: 'Could not reach http://10.0.0.9:5001.'};

async function renderSettings() {
  const navigation = {goBack: jest.fn(), navigate: jest.fn()};
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <SettingsScreen navigation={navigation} />
      </ThemeProvider>,
    );
  });
  // Let the mount effect (override read + resolve) settle.
  await ReactTestRenderer.act(async () => {});
  return {tree, navigation};
}

beforeEach(() => {
  jest.clearAllMocks();
  SecureStorage.getApiBaseUrlOverride.mockResolvedValue(null);
  (resolveApiBaseUrl as jest.Mock).mockResolvedValue('http://10.0.2.2:5001');
  (testApiConnection as jest.Mock).mockResolvedValue(REACHABLE);
});

function hasText(tree: ReactTestRenderer.ReactTestRenderer, needle: string) {
  return tree.root.findAllByType(Text).some(node => String(node.props.children).includes(needle));
}

describe('SettingsScreen — API server address', () => {
  it('shows the pinned address and a reset control when an override is set', async () => {
    SecureStorage.getApiBaseUrlOverride.mockResolvedValue(OVERRIDE_URL);
    const {tree} = await renderSettings();

    const input = tree.root.findByProps({testID: 'server-editor-input'});
    expect(input.props.value).toBe(OVERRIDE_URL);
    expect(tree.root.findAllByProps({testID: 'server-editor-reset'}).length).toBeGreaterThan(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('hides the reset control when automatic discovery is in use', async () => {
    const {tree} = await renderSettings();

    expect(tree.root.findAllByProps({testID: 'server-editor-reset'}).length).toBe(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('saves a reachable address and applies it at runtime', async () => {
    const {tree} = await renderSettings();

    const input = tree.root.findByProps({testID: 'server-editor-input'});
    ReactTestRenderer.act(() => input.props.onChangeText('  http://192.168.0.160:5001  '));

    const save = tree.root.findByProps({testID: 'server-editor-save'});
    await ReactTestRenderer.act(async () => {
      await save.props.onPress();
    });

    expect(testApiConnection).toHaveBeenCalledWith('http://192.168.0.160:5001');
    expect(setApiBaseUrlOverride).toHaveBeenCalledWith('http://192.168.0.160:5001');
    // The axios client must be rebuilt and SignalR re-pointed, otherwise the old
    // (unreachable) host keeps being used for the rest of the session.
    expect(resetApiClient).toHaveBeenCalled();
    expect(tree.root.findAllByProps({testID: 'server-editor-reset'}).length).toBeGreaterThan(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('refuses to save an address that does not answer', async () => {
    (testApiConnection as jest.Mock).mockResolvedValue(UNREACHABLE);
    const {tree} = await renderSettings();

    const input = tree.root.findByProps({testID: 'server-editor-input'});
    ReactTestRenderer.act(() => input.props.onChangeText('http://192.168.0.160:5001'));

    const save = tree.root.findByProps({testID: 'server-editor-save'});
    await ReactTestRenderer.act(async () => {
      await save.props.onPress();
    });

    // A pinned address that cannot answer would break every request with no hint
    // that the address is the cause, so nothing is persisted.
    expect(setApiBaseUrlOverride).not.toHaveBeenCalled();
    expect(resetApiClient).not.toHaveBeenCalled();
    expect(hasText(tree, 'Could not reach')).toBe(true);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('tests the address on demand without saving it', async () => {
    const {tree} = await renderSettings();

    const input = tree.root.findByProps({testID: 'server-editor-input'});
    ReactTestRenderer.act(() => input.props.onChangeText('http://192.168.0.160:5001'));

    const test = tree.root.findByProps({testID: 'server-editor-test'});
    await ReactTestRenderer.act(async () => {
      await test.props.onPress();
    });

    expect(testApiConnection).toHaveBeenCalledWith('http://192.168.0.160:5001');
    expect(setApiBaseUrlOverride).not.toHaveBeenCalled();
    expect(hasText(tree, 'Server is reachable')).toBe(true);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('rejects a malformed address without probing or persisting it', async () => {
    const {tree} = await renderSettings();

    const input = tree.root.findByProps({testID: 'server-editor-input'});
    ReactTestRenderer.act(() => input.props.onChangeText('192.168.0.160:5001'));

    const save = tree.root.findByProps({testID: 'server-editor-save'});
    await ReactTestRenderer.act(async () => {
      await save.props.onPress();
    });

    expect(testApiConnection).not.toHaveBeenCalled();
    expect(setApiBaseUrlOverride).not.toHaveBeenCalled();
    expect(hasText(tree, 'Enter a full address')).toBe(true);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('clears the override and returns to automatic discovery', async () => {
    SecureStorage.getApiBaseUrlOverride.mockResolvedValue(OVERRIDE_URL);
    const {tree} = await renderSettings();

    const reset = tree.root.findByProps({testID: 'server-editor-reset'});
    await ReactTestRenderer.act(async () => {
      await reset.props.onPress();
    });

    expect(setApiBaseUrlOverride).toHaveBeenCalledWith(null);
    expect(resetApiClient).toHaveBeenCalled();
    expect(tree.root.findAllByProps({testID: 'server-editor-reset'}).length).toBe(0);

    ReactTestRenderer.act(() => tree.unmount());
  });
});
