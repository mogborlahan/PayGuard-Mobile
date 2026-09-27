/**
 * @format
 *
 * Verifies the FAB / hamburger navigation contract:
 *  - the FAB is HIDDEN on FLOW screens (details, chat, payment, KYC, settings —
 *    pages with bottom-edge controls of their own), and reappears once the user
 *    backs out to the section root;
 *  - section pages — every stack root, plus the Escrow links (PaymentLinks) and
 *    Profile — keep the FAB for quick tab jumps;
 *  - from a section root, tapping any FAB item routes to that section's DEFAULT
 *    (root) page, and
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
import {ThemeProvider} from '../src/context/ThemeContext';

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

// ── Mock-capability mock ─────────────────────────────────────────────
// The More menu only offers Mock Flow when the server advertises mock capability
// (DD-T02/DD-03 hardening). These tests are about navigation mechanics for a
// development surface, so they default to enabled; the gate itself is asserted in
// its own describe below, which flips this to false.
const mockUseMockCapability = jest.fn(() => true);

jest.mock('../src/hooks/useMockCapability', () => ({
  useMockCapability: () => mockUseMockCapability(),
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

// The accessibilityLabel is mirrored onto several descendants of the FAB
// TouchableOpacity, so assert visibility with 0 (hidden) vs >0 (present).
function fabVisible() {
  return tree.root.findAllByProps({accessibilityLabel: 'Open navigation menu'}).length > 0;
}

async function goBack() {
  ReactTestRenderer.act(() => {
    navRef.goBack();
  });
  await flush();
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
      <ThemeProvider>
        <NavigationContainer ref={navRef}>
          <MainTabs />
        </NavigationContainer>
      </ThemeProvider>,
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
  // Tests share one live navigator (beforeAll renders once), so always start
  // from a pristine [MoreMenu] — later pushes then stack exactly as expected.
  ReactTestRenderer.act(() => {
    navRef.navigate('More', {screen: 'MoreMenu', pop: true});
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
describe('FAB nav — hidden on pushed screens, present at roots, defaults from roots', () => {
  beforeAll(async () => {
    await renderApp();
  });

  afterEach(async () => {
    await flush();
  });

  it('disappears on a pushed TransactionDetail and returns after back to the list', async () => {
    await buildDeepTransactions();
    expect(nestedIndex('Transactions')).toBe(1);
    expect(fabVisible()).toBe(false); // never covers bottom controls on details

    await goBack(); // the screen's own back affordance -> stack root
    expect(nestedIndex('Transactions')).toBe(0);
    expect(fabVisible()).toBe(true);
  });

  it('Home FAB from the Transactions list root returns to the Home tab', async () => {
    await buildDeepTransactions();
    await goBack();

    pressFab('Navigate to Home');
    await flush();
    expect(navRef.getRootState().index).toBe(0); // Home is tab index 0
  });

  it('Disputes FAB from the Home root lands on DisputesList', async () => {
    pressFab('Navigate to Disputes');
    await flush();
    expect(nestedNames('Disputes')).toEqual(['DisputesList']);
    expect(nestedIndex('Disputes')).toBe(0);
  });

  it('FAB → Transactions from Home lands on the list root with the FAB present', async () => {
    // The exact flow that regressed on device: expand the menu, tap
    // "Transactions", and the page must land on the list ROOT (closing the menu,
    // FAB visible, header back button available) — never a stranded stack
    // position with neither a FAB nor a back button.
    pressFab('Open navigation menu');
    await flush();
    pressFab('Navigate to Transactions');
    await flush(200); // menu was open, so go() navigates after its 120ms reveal delay
    expect(nestedNames('Transactions')).toEqual(['TransactionsList']);
    expect(nestedIndex('Transactions')).toBe(0);
    expect(fabVisible()).toBe(true);
  });

  it('deep DisputeDetail hides the FAB until backed out to the list', async () => {
    await buildDeepDisputes();
    expect(nestedIndex('Disputes')).toBe(1);
    expect(fabVisible()).toBe(false);

    await goBack();
    expect(nestedIndex('Disputes')).toBe(0);
    expect(fabVisible()).toBe(true);
  });

  it('More FAB is hidden deep in the More stack and resets from the menu root', async () => {
    await buildDeepMore();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Kyc', 'Notifications']);
    expect(fabVisible()).toBe(false);

    await goBack(); // Notifications -> Kyc
    await goBack(); // Kyc -> MoreMenu root
    expect(nestedNames('More')).toEqual(['MoreMenu']);
    expect(fabVisible()).toBe(true);

    pressFab('Navigate to More');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu']);
    expect(nestedIndex('More')).toBe(0);
  });

  it('Escrow FAB from the More menu root resets to [MoreMenu, PaymentLinks]', async () => {
    await buildDeepMore();
    await goBack();
    await goBack();

    pressFab('Navigate to Escrow');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'PaymentLinks']);
    expect(nestedIndex('More')).toBe(1);
    expect(fabVisible()).toBe(true); // Escrow (payment links) is a section page — FAB stays
  });

  it('Profile FAB from the More menu root resets to [MoreMenu, Profile]', async () => {
    await buildDeepMore();
    await goBack();
    await goBack();

    pressFab('Navigate to Profile');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Profile']);
    expect(nestedIndex('More')).toBe(1);
    expect(fabVisible()).toBe(true); // Profile is a section page — FAB stays
  });
});

describe('More menu items — reset stack so back lands on the menu root', () => {
  beforeAll(async () => {
    await renderApp();
  });

  afterEach(async () => {
    await flush();
  });

  // Land on the More menu ROOT directly (use the FAB's More item or the More
  // tab; pushing flow screens from the menu hides the FAB, so pop back to the
  // menu root rather than reaching it through a flow screen).
  async function goToMoreMenu() {
    ReactTestRenderer.act(() => {
      navRef.navigate('More', {screen: 'MoreMenu', pop: true});
    });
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
    // Build a deep More stack, back out to the menu, then tap an item.
    await buildDeepMore();
    await goBack();
    await goBack();
    expect(nestedNames('More')).toEqual(['MoreMenu']);

    pressMoreMenuItem('KYC Verification');
    await flush();
    expect(nestedNames('More')).toEqual(['MoreMenu', 'Kyc']);
  });
});

describe('Mock capability gate — Mock Flow is absent when the server does not advertise it', () => {
  beforeAll(async () => {
    mockUseMockCapability.mockReturnValue(false);
    await renderApp();
  });

  afterAll(() => {
    mockUseMockCapability.mockReturnValue(true);
  });

  afterEach(async () => {
    await flush();
  });

  // Collect every string rendered anywhere in the tree, so "the item is not there" is
  // asserted against what the user can actually see rather than against internals.
  function renderedTexts(): string[] {
    const out: string[] = [];
    const walk = (node: any) => {
      if (node == null) return;
      if (typeof node === 'string') {
        out.push(node);
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node.children) node.children.forEach(walk);
    };
    walk(tree!.toJSON());
    return out;
  }

  it('does not offer the Mock Flow menu entry', async () => {
    ReactTestRenderer.act(() => {
      navRef.navigate('More', {screen: 'MoreMenu', pop: true});
    });
    await flush();

    const texts = renderedTexts();
    expect(texts).not.toContain('Mock Flow (E2E)');
    // A neighbouring, always-present entry proves the menu rendered at all — so the
    // assertion above is about this item specifically, not an empty screen.
    expect(texts).toContain('KYC Verification');
  });

  it('does not register the MockFlow route, so it cannot be navigated to', async () => {
    ReactTestRenderer.act(() => {
      navRef.navigate('More', {screen: 'MockFlow'});
    });
    await flush();

    // Navigation to an unregistered screen is a no-op: the stack stays at its root
    // rather than mounting the wizard.
    expect(nestedNames('More')).toEqual(['MoreMenu']);
  });
});
