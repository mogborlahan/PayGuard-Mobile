import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import RegisterScreen from '../src/screens/auth/RegisterScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

const mockRegisterNin = jest.fn();

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    registerNin: (...args: any[]) => mockRegisterNin(...args),
    setEmail: jest.fn(),
    verifyEmail: jest.fn(),
    setPhone: jest.fn(),
    verifyPhone: jest.fn(),
    setupCredentials: jest.fn(),
  }),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

describe('RegisterScreen NIN gate', () => {
  it('keeps Continue disabled until NIN is exactly 11 digits and consent is checked', async () => {
    const navigation = {replace: jest.fn(), navigate: jest.fn(), goBack: jest.fn()};
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <RegisterScreen
            navigation={navigation}
            route={{params: {contractAccepted: true, contractVersion: 'v1.0', startFresh: true}}}
          />
        </ThemeProvider>,
      );
    });
    await ReactTestRenderer.act(async () => {});

    const input = tree.root.findByProps({placeholder: '11-digit NIN'});
    const button = tree.root.findByProps({testID: 'register-nin-continue'});

    expect(button.props.disabled).toBe(true);
    await ReactTestRenderer.act(async () => input.props.onChangeText('1234567890'));
    expect(tree.root.findByProps({testID: 'register-nin-continue'}).props.disabled).toBe(true);

    await ReactTestRenderer.act(async () => input.props.onChangeText('12345678901'));
    expect(tree.root.findByProps({testID: 'register-nin-continue'}).props.disabled).toBe(true);

    const consentRow = tree.root.findByProps({accessibilityLabel: 'Authorize NIN verification'});
    await ReactTestRenderer.act(async () => consentRow.props.onPress());
    expect(tree.root.findByProps({testID: 'register-nin-continue'}).props.disabled).toBe(false);
    await ReactTestRenderer.act(async () => { tree.unmount(); });
  });
});
