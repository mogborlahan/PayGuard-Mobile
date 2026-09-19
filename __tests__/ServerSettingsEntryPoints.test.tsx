/**
 * @format
 *
 * Regression test for the recovery dead-end: if the API address is wrong, login
 * fails — so the address editor must be reachable BEFORE authentication, from the
 * login screen and from the contract screen's connection error.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import LoginScreen from '../src/screens/auth/LoginScreen';
import ServerSettingsScreen from '../src/screens/auth/ServerSettingsScreen';
import {AuthStackParamList} from '../src/types';
import {ThemeProvider} from '../src/context/ThemeContext';

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({login: jest.fn(), user: null, logout: jest.fn()}),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn()}),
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
  // These screens only expose the editor when overrides are honoured (dev builds).
  SERVER_OVERRIDE_ENABLED: true,
  SERVER_CHOICE_ENABLED: false,
  getSelectableServers: jest.fn(() => []),
  getDefaultBaseUrl: jest.fn(() => 'http://10.0.2.2:5001'),
  resolveApiBaseUrl: jest.fn().mockResolvedValue('http://10.0.2.2:5001'),
  setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  testApiConnection: jest.fn().mockResolvedValue({ok: true, message: 'Server is reachable.'}),
}));

async function render(element: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<ThemeProvider>{element}</ThemeProvider>);
  });
  await ReactTestRenderer.act(async () => {});
  return tree;
}

describe('server address entry points (pre-login)', () => {
  it('routes from the login screen to the server settings screen', async () => {
    const navigation = {navigate: jest.fn(), goBack: jest.fn()};
    const tree = await render(<LoginScreen navigation={navigation} route={{params: {}}} />);

    const link = tree.root.findByProps({testID: 'login-server-settings'});
    ReactTestRenderer.act(() => link.props.onPress());

    expect(navigation.navigate).toHaveBeenCalledWith('ServerSettings');
    ReactTestRenderer.act(() => tree.unmount());
  });

  it('registers ServerSettings in the auth stack param list', () => {
    // Compile-time contract: the route must exist in AuthStackParamList, otherwise
    // navigating to it would silently do nothing.
    const route: keyof AuthStackParamList = 'ServerSettings';
    expect(route).toBe('ServerSettings');
  });

  it('renders the editor on the pre-login server settings screen', async () => {
    const navigation = {goBack: jest.fn(), navigate: jest.fn()};
    const tree = await render(<ServerSettingsScreen navigation={navigation} />);

    expect(tree.root.findAllByProps({testID: 'server-editor-input'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-save'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({testID: 'server-editor-test'}).length).toBeGreaterThan(0);
    const showsHelp = tree.root
      .findAllByType(Text)
      .some(node => String(node.props.children).includes('Server Settings'));
    expect(showsHelp).toBe(true);

    ReactTestRenderer.act(() => tree.unmount());
  });
});
