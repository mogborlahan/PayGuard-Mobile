/**
 * @format
 *
 * A release build pins the API server address at build time. An editor that cannot take
 * effect is worse than none — the user would repoint the app and still be talking to the
 * built-in server — so the editor is replaced by a short notice.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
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

jest.mock('../src/utils/network', () => ({
  SERVER_OVERRIDE_ENABLED: false,
  SERVER_CHOICE_ENABLED: false,
  getSelectableServers: jest.fn(() => []),
  getDefaultBaseUrl: jest.fn(() => 'https://api.payguard.ng'),
  resolveApiBaseUrl: jest.fn().mockResolvedValue('https://api.payguard.ng'),
  setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  testApiConnection: jest.fn(),
}));

const network = require('../src/utils/network') as {SERVER_OVERRIDE_ENABLED: boolean};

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
  network.SERVER_OVERRIDE_ENABLED = false;
});

function hasText(tree: ReactTestRenderer.ReactTestRenderer, needle: string) {
  return tree.root.findAllByType(Text).some(node => String(node.props.children).includes(needle));
}

describe('ServerAddressEditor — release builds', () => {
  it('explains the fixed address instead of offering controls', async () => {
    const tree = await renderEditor();

    expect(tree.root.findAllByProps({testID: 'server-editor-fixed'}).length).toBeGreaterThan(0);
    expect(hasText(tree, 'cannot be repointed')).toBe(true);
    expect(hasText(tree, 'https://api.payguard.ng')).toBe(true);
    expect(tree.root.findAllByProps({testID: 'server-editor-input'})).toHaveLength(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-save'})).toHaveLength(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('shows the editor when overrides are allowed (dev builds)', async () => {
    network.SERVER_OVERRIDE_ENABLED = true;
    const tree = await renderEditor();

    expect(tree.root.findAllByProps({testID: 'server-editor-input'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-fixed'})).toHaveLength(0);

    ReactTestRenderer.act(() => tree.unmount());
  });
});
