/**
 * @format
 *
 * Verifies the FAB / hamburger navigation contract:
 *  - tapping any FAB item routes to that section's DEFAULT (root) page, even
 *    when tapped from a deep screen inside the section's stack, and
 *  - tapping any More menu item resets the More stack to [MoreMenu, target]
 *    so back navigation never lands on intermediate screens.
 *
 * Renders the REAL MainTabs navigator (NavigationContainer + native stacks +
 * the custom FloatingTabBar) and inspects the navigation state after taps.
 *
 * Deep stacks are built realistically: land on the tab root first, then push
 * the detail screen — matching how a user actually gets deep.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import MainTabs from '../src/navigation/MainTabs';

// ── Native-module mocks ────────────────────────────────────────────────
// NOTE: react-native-safe-area-context and react-native-svg are NOT mocked —
// the pre-existing App.test.tsx renders the whole app (including MainTabs and
// the FloatingTabBar with its SVG icons) against the real libraries and passes,
// so the real modules are known to render fine under @react-native/jest-preset.

// ── Auth / toast context mocks ──────────────────────────────────────────
const mockUseAuth = jest.fn(() => ({
  isLoggedIn: true,
  user: {userId: 'u1', firstName: 'Test', lastName: 'User', roles: ['Buyer', 'Seller'], kycEscrowId: 'ESC-1'},
  activeRole: 'Seller',
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn()}),
}));

// ── Screen stubs: render their own name so we can assert active screens ──
function mockScreenStub(name: string) {
  const React = require('react');
  const {Text} = require('react-native');
  return function ScreenStub() {
    return React.createElement(Text, null, name);
  };
}

jest.mock('../src/screens/home/DashboardScreen', () => mockScreenStub('DashboardScreen'));
jest.mock('../src/screens/transactions/TransactionsScreen', () => mockScreenStub('TransactionsScreen'));
jest.mock('../src/screens/transactions/TransactionDetailScreen', () => mockScreenStub('TransactionDetailScreen'));
jest.mock('../src/screens/disputes/DisputesScreen', () => mockScreenStub('DisputesScreen'));
jest.mock('../src/screens/disputes/DisputeDetailScreen', () => mockScreenStub('DisputeDetailScreen'));
jest.mock('../src/screens/payments/PaymentLinksScreen', () => mockScreenStub('PaymentLinksScreen'));
jest.mock('../src/screens/payments/PaymentScreen', () => mockScreenStub('PaymentScreen'));
jest.mock('../src/screens/payments/CreatePaymentLinkScreen', () => mockScreenStub('CreatePaymentLinkScreen'));
jest.mock('../src/screens/kyc/KycScreen', () => mockScreenStub('KycScreen'));
jest.mock('../src/screens/notifications/NotificationsScreen', () => mockScreenStub('NotificationsScreen'));
jest.mock('../src/screens/settings/SettingsScreen', () => mockScreenStub('SettingsScreen'));
jest.mock('../src/screens/settings/ProfileScreen', () => mockScreenStub('ProfileScreen'));
jest.mock('../src/screens/TrustScoreScreen', () => mockScreenStub('TrustScoreScreen'));
jest.mock('../src/screens/MockFlowScreen', () => mockScreenStub('MockFlowScreen'));
jest.mock('../src/screens/about/AboutScreen', () => mockScreenStub('AboutScreen'));
jest.mock('../src/screens/NotFoundScreen', () => mockScreenStub('NotFoundScreen'));

// ── Helpers ─────────────────────────────────────────────────────────────
let tree: ReactTestRenderer.ReactTestRenderer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped navigation container ref
let navRef: any;

const flush = async (ms = 30) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(() => r(), ms));
  });
};

function tabState(tabName: string) {
  const root: any = navRef.getRootState();
  const tab = root.routes.find((r: any) => r.name === tabName);
  return tab?.state;
}

function nestedNames(tabName: string) {
  const s = tabState(tabName);
  return s ? s.routes.map((r: any) => r.name) : [];
}

function nestedIndex(tabName: string) {
  const s = tabState(tabName);
  return s?.index;
}

function pressFab(label: string) {
  ReactTestRenderer.act(() => {
    tree.root.findByProps({accessibilityLabel: label}).props.onPress();
  });
}

// Walk up from the matching menu Text to the TouchableOpacity carrying onPress.
function pressMoreMenuItem(title: string) {
  const text = tree.root.findAll(
    (n: any) => n.type === Text && n.props.children === title,
  )[0];
  let node: any = text;
  while (node && !node.props.onPress) node = node.parent;
  ReactTestRenderer.act(() => {
    node.props.onPress();
  });
}

async function renderApp() {
  await ReactTestRenderer.act(async () => {
    navRef = createNavigationContainerRef();
    tree = ReactTestRenderer.create(
      <NavigationContainer ref={navRef}>
        <MainTabs />
      </NavigationContainer>,
    );
    await new Promise<void>(r => setTimeout(() => r(), 20));
  });
}

// Build a deep stack the way a user actually would: land on the section root,
// then push the detail screen on top.
async function buildDeepTransactions() {
  ReactTestRenderer.act(() => {
    navRef.navigate('Transactions');
  });
  await flush();
  ReactTestRenderer.act(() => {
    navRef.navigate('Transactions', {screen: 'TransactionDetail', params: {id: 't1'}});
  });
  await flush();
}

async function buildDeepDisputes() {
  ReactTestRenderer.act(() => {
    navRef.navigate('Disputes');
  });
  await flush();
  ReactTestRenderer.act(() => {
    navRef.navigate('Disputes', {screen: 'DisputeDetail', params: {id: 'd1'}});
  });
  await flush();
}

async function buildDeepMore() {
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
}

// ── Tests ───────────────────────────────────────────────────────────────
describe('FAB navigation — always lands on the section default page', () => {
  beforeAll(async () => {
    await renderApp();
  });

  afterEach(async () => {
    await flush();
  });

  it('Home FAB from a deep Transactions screen returns to the Home tab', async () => {
    await buildDeepTransactions();
    expect(nestedIndex('Transactions')).toBe(1);

    pressFab('Navigate to Home');
    await flush();
    expect(navRef.getRootState().index).toBe(0); // Home is tab index 0
  });

  it('Transactions FAB pops a deep TransactionDetail back to TransactionsList', async () => {
    await buildDeepTransactions();
    expect(nestedIndex('Transactions')).toBe(1);

    pressFab('Navigate to Transactions');
    await flush();
    expect(nestedIndex('Transactions')).toBe(0);
    expect(nestedNames('Transactions')).toEqual(['TransactionsList']);
  });

  it('Disputes FAB pops a deep DisputeDetail back to DisputesList', async () => {
    await buildDeepDisputes();
    expect(nestedIndex('Disputes')).toBe(1);

    pressFab('Navigate to Disputes');
    await flush();
    expect(nestedIndex('Disputes')).toBe(0);
    expect(nestedNames('Disputes')).toEqual(['DisputesList']);
  });

  it('Escrow FAB resets a deep More stack to [MoreMenu, PaymentLinks]', async () => {
    await buildDeepMore();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Kyc', 'Notifications']);

    pressFab('Navigate to Escrow');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'PaymentLinks']);
    expect(nestedIndex('More')).toBe(1);
  });

  it('Profile FAB resets a deep More stack to [MoreMenu, Profile]', async () => {
    await buildDeepMore();

    pressFab('Navigate to Profile');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Profile']);
    expect(nestedIndex('More')).toBe(1);
  });

  it('More FAB resets a deep More stack back to the menu root', async () => {
    await buildDeepMore();

    pressFab('Navigate to More');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu']);
    expect(nestedIndex('More')).toBe(0);
  });
});

describe('More menu items — reset stack so back lands on the menu root', () => {
  beforeAll(async () => {
    await renderApp();
  });

  afterEach(async () => {
    await flush();
  });

  async function goToMoreMenu() {
    pressFab('Navigate to More');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu']);
  }

  async function expectResetTo(route: string) {
    const names = nestedNames('More');
    expect(names).toEqual(['MoreMenu', route]);
    expect(nestedIndex('More')).toBe(1);
  }

  it('Trust Profile resets to [MoreMenu, TrustScore]', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('Trust Profile');
    await flush();
    await expectResetTo('TrustScore');
  });

  it('KYC Verification resets to [MoreMenu, Kyc]', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('KYC Verification');
    await flush();
    await expectResetTo('Kyc');
  });

  it('Notifications resets to [MoreMenu, Notifications]', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('Notifications');
    await flush();
    await expectResetTo('Notifications');
  });

  it('Settings resets to [MoreMenu, Settings]', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('Settings');
    await flush();
    await expectResetTo('Settings');
  });

  it('About resets to [MoreMenu, About]', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('About');
    await flush();
    await expectResetTo('About');
  });

  it('Mock Flow (E2E) resets to [MoreMenu, MockFlow] for sellers', async () => {
    await goToMoreMenu();
    pressMoreMenuItem('Mock Flow (E2E)');
    await flush();
    await expectResetTo('MockFlow');
  });

  it('tapping a More menu item when the stack is already deep still resets it', async () => {
    // Build a deep More stack, then go home to the menu and tap an item.
    await buildDeepMore();
    await goToMoreMenu();

    pressMoreMenuItem('KYC Verification');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Kyc']);
  });
});
