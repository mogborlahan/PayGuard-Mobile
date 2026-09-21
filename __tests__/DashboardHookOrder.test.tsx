/**
 * @format
 *
 * Regression test for the "React has detected a change in the order of Hooks called by
 * DashboardScreen" crash.
 *
 * The dashboard picks a trend icon with `trustScore >= 50 ? Icons.TrendingUp : Icons.TrendingDown`
 * and the icons are components that call useTheme() internally. Calling one as a plain function
 * (`trendIcon({size: 13})`) inside JSX does not render a child — it inlines useContext() into
 * DashboardScreen's own hook list. Because that call sits *after* the `if (loading) return
 * <SkeletonLoader />` early return, the first render never reached it and every render after the
 * data arrived added one hook: 35 hooks then 36, with a different hook in slot 36.
 *
 * The test renders the real screen, lets the loading state resolve, and asserts React never
 * reported a hook-order change — plus that the body actually rendered, so a swallowed early return
 * cannot make it pass vacuously.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import DashboardScreen from '../src/screens/home/DashboardScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

// ── Context mocks ───────────────────────────────────────────────────────
const mockUser = {
  userId: 'u1',
  firstName: 'Test',
  lastName: 'User',
  roles: ['Buyer', 'Seller'],
  kycEscrowId: 'ESC-1',
  kycStatus: 'Verified',
  trustScore: 60,
};

// Identity-stable references. A per-call object literal gives the dashboard a new `refreshProfile`
// on every render, so its load effect re-runs for ever and the async act() flush never settles
// (jest then times the test out rather than reporting anything useful). Same trap the other
// DashboardScreen tests document.
const mockSwitchRole = jest.fn().mockResolvedValue(null);
const mockRefreshProfile = jest.fn().mockResolvedValue(undefined);
const mockAuth = {
  isLoggedIn: true,
  user: mockUser,
  activeRole: 'Seller',
  switchRole: mockSwitchRole,
  refreshProfile: mockRefreshProfile,
};
const mockSignalR = {subscribeTransactionUpdates: jest.fn(() => jest.fn())};
const mockToast = {show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn()};

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('../src/context/SignalRContext', () => ({
  useSignalR: () => mockSignalR,
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => mockToast,
}));

jest.mock('../src/api/escrow', () => ({
  escrowApi: {list: jest.fn().mockResolvedValue([])},
}));

jest.mock('../src/api/trustScore', () => ({
  trustScoreApi: {getMyTrustScore: jest.fn().mockResolvedValue(null)},
  scoreAppealApi: {appeal: jest.fn().mockResolvedValue({})},
}));

jest.mock('../src/api/paymentLink', () => ({
  paymentLinkApi: {
    get: jest.fn().mockResolvedValue(null),
    getAnalytics: jest.fn().mockResolvedValue(null),
    decline: jest.fn().mockResolvedValue({}),
    redeem: jest.fn().mockResolvedValue({}),
  },
}));

// The animated placeholder loops forever under jest, so async act() never settles.
jest.mock('../src/components/SkeletonLoader', () => {
  const React = require('react');
  const {Text} = require('react-native');
  return function SkeletonLoader() {
    return React.createElement(Text, null, 'SkeletonLoader');
  };
});

// ── Helpers ─────────────────────────────────────────────────────────────
const stubNavigation = {
  addListener: jest.fn(() => jest.fn()),
  navigate: jest.fn(),
  goBack: jest.fn(),
  reset: jest.fn(),
  dispatch: jest.fn(),
  setOptions: jest.fn(),
  canGoBack: jest.fn(() => true),
  isFocused: jest.fn(() => true),
  getState: jest.fn(() => ({routes: [], index: 0})),
};

const flush = async (ms = 60) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, ms));
  });
};

describe('DashboardScreen hook order', () => {
  it('does not change its hook order when the loading state resolves', async () => {
    const errors: string[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <ThemeProvider>
            <DashboardScreen navigation={stubNavigation} />
          </ThemeProvider>,
        );
      });

      // Let loadData() resolve so the body renders after the skeleton — the transition that used to
      // add the stray hook.
      await flush(200);

      const hookOrderError = errors.find(e =>
        e.includes('change in the order of Hooks') || e.includes('Rules of Hooks'));
      expect(hookOrderError ?? '').toBe('');

      // Not vacuous: the hero card only renders once loading is false.
      const labels = tree!.root
        .findAll((n: any) => n.type === Text && typeof n.props.children === 'string')
        .map((n: any) => n.props.children as string);
      expect(labels).toContain('Active Escrow Value');
      expect(labels).toContain('Trust Standing');
    } finally {
      spy.mockRestore();
    }
  });
});
