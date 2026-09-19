/**
 * @format
 *
 * In a release build the server editor offers a picker over the servers the build was made
 * with — no free-text input, and nothing outside the list can be saved.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import ServerAddressEditor from '../src/components/ServerAddressEditor';
import {ThemeProvider} from '../src/context/ThemeContext';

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
    getTheme: jest.fn().mockResolvedValue('dark'),
    setTheme: jest.fn().mockResolvedValue(undefined),
  },
}));

const STAGING = 'https://staging.payguard.ng';
const PRODUCTION = 'https://api.payguard.ng';

jest.mock('../src/utils/network', () => ({
  SERVER_OVERRIDE_ENABLED: false,
  SERVER_CHOICE_ENABLED: true,
  getSelectableServers: jest.fn(() => ['https://staging.payguard.ng', 'https://api.payguard.ng']),
  getDefaultBaseUrl: jest.fn(() => 'https://api.payguard.ng'),
  resolveApiBaseUrl: jest.fn().mockResolvedValue('https://api.payguard.ng'),
  setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  testApiConnection: jest.fn(),
}));

const {setApiBaseUrlOverride} = require('../src/utils/network') as {setApiBaseUrlOverride: jest.Mock};

async function renderEditor() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <ServerAddressEditor />
      </ThemeProvider>,
    );
  });
  await ReactTestRenderer.act(async () => {});
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('ServerAddressEditor — build-time server list', () => {
  it('offers each allowed server and no free-text input', async () => {
    const tree = await renderEditor();

    expect(tree.root.findAllByProps({testID: 'server-editor-choice-0'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-choice-1'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-input'})).toHaveLength(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-fixed'})).toHaveLength(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('switches to the chosen server', async () => {
    const tree = await renderEditor();

    await ReactTestRenderer.act(async () => {
      tree.root.findByProps({testID: 'server-editor-choice-0'}).props.onPress();
    });

    expect(setApiBaseUrlOverride).toHaveBeenCalledWith(STAGING);
    expect(setApiBaseUrlOverride).not.toHaveBeenCalledWith(PRODUCTION);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('returns to automatic discovery', async () => {
    const tree = await renderEditor();

    await ReactTestRenderer.act(async () => {
      tree.root.findByProps({testID: 'server-editor-choose-automatic'}).props.onPress();
    });

    expect(setApiBaseUrlOverride).toHaveBeenCalledWith(null);

    ReactTestRenderer.act(() => tree.unmount());
  });
});
