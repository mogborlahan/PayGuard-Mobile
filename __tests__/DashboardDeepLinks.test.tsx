/**
 * @format
 *
 * Verifies that DashboardScreen's deep links into the More stack
 * (New Escrow → PaymentLinks, Generate Link → CreatePaymentLink) apply the
 * same reset treatment as the FAB: the More stack is reset to
 * [MoreMenu, screen] so back navigation never lands on intermediate screens.
 *
 * Renders the REAL MainTabs navigator with the REAL DashboardScreen (only the
 * network/context layers and the animated loading skeleton are stubbed) and
 * inspects the navigation state after tapping the quick-action tiles from a
 * deep More stack.
 *
 * NOTE: SkeletonLoader is stubbed because its Animated.loop keeps an async
 * ReactTestRenderer.act() from settling under jest (infinite re-flush).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import MainTabs from '../src/navigation/MainTabs';
import {ThemeProvider} from '../src/context/ThemeContext';

// ── Network / context mocks ────────────────────────────────────────────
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
    decline: jest.fn().mockResolvedValue({}),
    redeem: jest.fn().mockResolvedValue({}),
  },
}));

// Stable references — the real AuthContext keeps `refreshProfile`/`switchRole`
// identity-stable (useCallback), and DashboardScreen's loadData effect depends
// on `refreshProfile` identity. Per-render mock objects made that effect re-run
// on every render; each run re-calls loadData() which setRecentTxns() with a
// fresh `.slice(0, 5)` array (never Object.is-equal → never bails out), so the
// async act() flush looped forever (beforeAll hook timeout).
// Variables prefixed `mock` are allowed inside jest.mock factories.
const mockUser = {
  userId: 'u1',
  firstName: 'Test',
  lastName: 'User',
  roles: ['Buyer', 'Seller'],
  kycEscrowId: 'ESC-1',
  kycStatus: 'Verified',
  trustScore: 60,
};
const mockSwitchRole = jest.fn().mockResolvedValue(null);
const mockRefreshProfile = jest.fn().mockResolvedValue(undefined);

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    isLoggedIn: true,
    user: mockUser,
    activeRole: 'Seller',
    switchRole: mockSwitchRole,
    refreshProfile: mockRefreshProfile,
  }),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn()}),
}));

// ── Screen / component stubs ────────────────────────────────────────────
function mockStub(name: string) {
  const React = require('react');
  const {Text} = require('react-native');
  return function Stub() {
    return React.createElement(Text, null, name);
  };
}

// Animated loading placeholder — stubbed so async act() settles (see header).
jest.mock('../src/components/SkeletonLoader', () => mockStub('SkeletonLoader'));

jest.mock('../src/screens/transactions/TransactionsScreen', () => mockStub('TransactionsScreen'));
jest.mock('../src/screens/transactions/TransactionDetailScreen', () => mockStub('TransactionDetailScreen'));
jest.mock('../src/screens/disputes/DisputesScreen', () => mockStub('DisputesScreen'));
jest.mock('../src/screens/disputes/DisputeDetailScreen', () => mockStub('DisputeDetailScreen'));
jest.mock('../src/screens/payments/PaymentLinksScreen', () => mockStub('PaymentLinksScreen'));
jest.mock('../src/screens/payments/PaymentScreen', () => mockStub('PaymentScreen'));
jest.mock('../src/screens/payments/CreatePaymentLinkScreen', () => mockStub('CreatePaymentLinkScreen'));
jest.mock('../src/screens/kyc/KycScreen', () => mockStub('KycScreen'));
jest.mock('../src/screens/notifications/NotificationsScreen', () => mockStub('NotificationsScreen'));
jest.mock('../src/screens/settings/SettingsScreen', () => mockStub('SettingsScreen'));
jest.mock('../src/screens/settings/ProfileScreen', () => mockStub('ProfileScreen'));
jest.mock('../src/screens/TrustScoreScreen', () => mockStub('TrustScoreScreen'));
jest.mock('../src/screens/MockFlowScreen', () => mockStub('MockFlowScreen'));
jest.mock('../src/screens/about/AboutScreen', () => mockStub('AboutScreen'));
jest.mock('../src/screens/NotFoundScreen', () => mockStub('NotFoundScreen'));

// ── Helpers ─────────────────────────────────────────────────────────────
let tree: ReactTestRenderer.ReactTestRenderer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped navigation container ref
let navRef: any;

const flush = async (ms = 30) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(() => r(), ms));
  });
};

function nestedNames(tabName: string) {
  const root: any = navRef.getRootState();
  const tab = root.routes.find((r: any) => r.name === tabName);
  return tab?.state ? tab.state.routes.map((r: any) => r.name) : [];
}

// Walk up from the matching Text to the TouchableOpacity carrying onPress.
function pressLabel(label: string) {
  const text = tree.root.findAll(
    (n: any) => n.type === Text && n.props.children === label,
  )[0];
  expect(text).toBeDefined(); // fail clearly if the label isn't rendered
  let node: any = text;
  while (node && !node.props.onPress) node = node.parent;
  expect(node?.props?.onPress).toBeDefined();
  ReactTestRenderer.act(() => {
    node.props.onPress();
  });
}

async function renderApp() {
  await ReactTestRenderer.act(async () => {
    navRef = createNavigationContainerRef();
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <NavigationContainer ref={navRef}>
          <MainTabs />
        </NavigationContainer>
      </ThemeProvider>,
    );
  });
  // Let the DashboardScreen's loadData() resolve past its loading skeleton.
  await flush(150);
}

// Build a deep More stack, then land back on the Home dashboard.
async function buildDeepMoreAndGoHome() {
  ReactTestRenderer.act(() => {
    navRef.navigate('More');
  });
  await flush();
  ReactTestRenderer.act(() => {
    navRef.navigate('More', {screen: 'Kyc'});
  });
  await flush();
  ReactTestRenderer.act(() => {
    navRef.navigate('More', {screen: 'Notifications'});
  });
  await flush();
  ReactTestRenderer.act(() => {
    navRef.navigate('Home');
  });
  await flush();
}

// ── Tests ───────────────────────────────────────────────────────────────
describe('DashboardScreen deep links — reset the More stack so back lands on the menu root', () => {
  beforeAll(async () => {
    await renderApp();
  });

  afterEach(async () => {
    await flush();
  });

  it('New Escrow tile resets a deep More stack to [MoreMenu, PaymentLinks]', async () => {
    await buildDeepMoreAndGoHome();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Kyc', 'Notifications']);

    pressLabel('New Escrow');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'PaymentLinks']);
  });

  it('Generate Link tile resets a deep More stack to [MoreMenu, CreatePaymentLink]', async () => {
    await buildDeepMoreAndGoHome();

    pressLabel('Generate Link');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'CreatePaymentLink']);
  });
});
