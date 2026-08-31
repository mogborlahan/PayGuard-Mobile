import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import AcceptanceContractScreen from '../src/screens/auth/AcceptanceContractScreen';
import {authApi} from '../src/api/auth';

jest.mock('../src/api/auth', () => ({
  authApi: {
    getCurrentConsent: jest.fn(),
  },
}));

jest.mock('../src/utils/network', () => ({
  resolveApiBaseUrl: jest.fn().mockResolvedValue('http://localhost:5001'),
  getReadinessUrl: jest.fn((url?: string) => `${url || 'http://localhost:5001'}/api/health/ready`),
}));

const getCurrentConsent = authApi.getCurrentConsent as jest.Mock;

// Mock fetch for the probeHealth call inside AcceptanceContractScreen
const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({}),
  });
});
afterEach(() => {
  global.fetch = originalFetch;
});

function renderContract() {
  const navigation = {
    replace: jest.fn(),
    goBack: jest.fn(),
  };
  let tree!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <AcceptanceContractScreen navigation={navigation} />,
    );
  });
  return {tree, navigation};
}

const contract = {
  title: 'Acceptance and Usage Contract',
  version: 'v1.0',
  effectiveDate: '2026-08-07',
  faceMatchMinimumPercent: 80,
  sections: Array.from({length: 7}, (_, index) => ({
    heading: `${index + 1}. Section`,
    body: 'NIN, liveness, and face match terms.',
  })),
};

describe('AcceptanceContractScreen', () => {
  beforeEach(() => {
    getCurrentConsent.mockResolvedValue(contract);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('keeps Agree and Continue disabled until the scroll reaches the bottom', async () => {
    const {tree, navigation} = renderContract();
    await ReactTestRenderer.act(async () => {});

    const scroll = tree.root.findByProps({testID: 'acceptance-contract-scroll'});
    const continueButton = tree.root.findByProps({testID: 'acceptance-contract-continue'});

    expect(continueButton.props.disabled).toBe(true);
    expect(continueButton.props.accessibilityState).toEqual({disabled: true});
    expect(navigation.replace).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => {
      scroll.props.onScroll({
        nativeEvent: {
          contentOffset: {y: 440},
          contentSize: {height: 1000},
          layoutMeasurement: {height: 560},
        },
      });
    });

    expect(continueButton.props.disabled).toBe(false);
    expect(continueButton.props.accessibilityState).toEqual({disabled: false});

    ReactTestRenderer.act(() => {
      continueButton.props.onPress();
    });

    expect(navigation.replace).toHaveBeenCalledWith('Register', {
      contractAccepted: true,
      startFresh: true,
      contractVersion: 'v1.0',
    });
    ReactTestRenderer.act(() => {
      tree.unmount();
    });
  });

  it('keeps registration blocked when the contract endpoint fails', async () => {
    getCurrentConsent.mockRejectedValueOnce(new Error('offline'));
    const {tree, navigation} = renderContract();
    await ReactTestRenderer.act(async () => {});

    const continueButton = tree.root.findByProps({testID: 'acceptance-contract-continue'});
    expect(continueButton.props.disabled).toBe(true);
    expect(navigation.replace).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => {
      tree.unmount();
    });
  });

  it('allows the user to leave without accepting', async () => {
    const {tree, navigation} = renderContract();
    await ReactTestRenderer.act(async () => {});
    const backButton = tree.root.findByProps({testID: 'acceptance-contract-back'});

    ReactTestRenderer.act(() => {
      backButton.props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.replace).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => {
      tree.unmount();
    });
  });
});
