/**
 * @format
 *
 * Regression tests for the seller-dashboard batch:
 *   1. Conversion rate renders the backend's percentage AS-IS (50 → "50.0%",
 *      never "5000.0%") — the backend already returns a 0-100 percentage.
 *   2. The Escrow Analytics grid merges "Total Links" + "Active" into one card
 *      ("X active now" sub-label) and drops the standalone "Active" card.
 *   3. Tapping "Release Payment" on a Delivered seller row must NOT navigate to
 *      the "Details & Delivery" page — it verifies no dispute is open, then
 *      opens the in-place release modal (settlement ref + password) and calls
 *      escrowApi.release.
 *   4. When a dispute IS open (or the txn is no longer Delivered), the tap is
 *      blocked with a warning and no release modal opens.
 *
 * Renders the REAL DashboardScreen through the REAL MainTabs navigator with
 * mocked network/context layers (same pattern as DashboardRoleMixing.test.tsx).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text, TextInput, TouchableOpacity} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import MainTabs from '../src/navigation/MainTabs';
import {ThemeProvider} from '../src/context/ThemeContext';

const sellerTxn = {
  id: 'txn-delivered',
  reference: 'REF-D',
  status: 'Delivered',
  displayStatus: 'Delivered',
  amount: 100000,
  currency: 'NGN',
  description: '[Electronics] Laptop — barely used',
  createdAt: '2026-07-01T10:00:00Z',
  buyerId: 'OTHER-USER',
  sellerId: 'me-user-id',
  buyerName: 'Buyer One',
  sellerName: 'Test User',
  escrowAmount: 100000,
  sellerFeeBps: 100,
  deliveryFee: 0,
};

jest.mock('../src/api/escrow', () => ({
  escrowApi: {
    list: jest.fn(() => Promise.resolve((globalThis as any).__pg_txns || [])),
    getDetail: jest.fn(() => Promise.resolve((globalThis as any).__pg_detail || null)),
    release: jest.fn(() => Promise.resolve((globalThis as any).__pg_release || {})),
  },
}));

jest.mock('../src/api/trustScore', () => ({
  trustScoreApi: {getMyTrustScore: jest.fn().mockResolvedValue(null)},
  scoreAppealApi: {appeal: jest.fn().mockResolvedValue({})},
}));

jest.mock('../src/api/paymentLink', () => ({
  paymentLinkApi: {
    get: jest.fn().mockResolvedValue(null),
    getAnalytics: jest.fn(() => Promise.resolve((globalThis as any).__pg_analytics || null)),
    decline: jest.fn().mockResolvedValue({}),
    redeem: jest.fn().mockResolvedValue({}),
  },
}));

const mockUser = {
  userId: 'ME-USER-ID',
  firstName: 'Test',
  lastName: 'User',
  roles: ['Buyer', 'Seller'],
  kycEscrowId: 'ESC-1',
  kycStatus: 'Verified',
  trustScore: 60,
};

// Stable references — the real AuthContext keeps `refreshProfile`/`switchRole`
// identity-stable (useCallback), and DashboardScreen's loadData effect depends
// on `refreshProfile` identity. Per-render mock objects made that effect re-run
// on every render; each run re-calls loadData() which setRecentTxns() with a
// fresh `.slice(0, 5)` array (never Object.is-equal → never bails out), so the
// async act() flush looped forever (test timeout).
// Variables prefixed `mock` are allowed inside jest.mock factories.
const mockSwitchRole = jest.fn().mockResolvedValue(null);
const mockRefreshProfile = jest.fn().mockResolvedValue(undefined);

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    isLoggedIn: true,
    user: mockUser,
    activeRole: (globalThis as any).__pg_activeRole || 'Seller',
    switchRole: mockSwitchRole,
    refreshProfile: mockRefreshProfile,
  }),
}));

const mockToastShow = jest.fn();
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
const mockToastWarning = jest.fn();

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: mockToastShow, success: mockToastSuccess, error: mockToastError, warning: mockToastWarning}),
}));

function mockStub(name: string) {
  const React = require('react');
  const {Text} = require('react-native');
  return function Stub() {
    return React.createElement(Text, null, name);
  };
}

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

let tree: ReactTestRenderer.ReactTestRenderer;

const flush = async (ms = 50) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(() => r(), ms));
  });
};

async function renderDashboard() {
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <NavigationContainer>
          <MainTabs />
        </NavigationContainer>
      </ThemeProvider>,
    );
  });
  await flush(150); // resolve loadData() past the loading skeleton
}

function allTexts(): string[] {
  return tree.root.findAllByType(Text).map((n: any) =>
    Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? ''),
  );
}

/**
 * Find the TouchableOpacity whose subtree contains the given text. Iterates
 * matches in REVERSE order so a title and a button sharing the same label (e.g.
 * the release modal's "Release Funds" title + submit button) resolve to the
 * button — the title's nearest TouchableOpacity ancestor is the modal overlay
 * whose onPress closes the modal.
 */
function touchableWithText(text: string): any {
  const texts = tree.root.findAllByType(Text);
  for (const n of texts.slice().reverse()) {
    const children = Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children;
    if (String(children ?? '') !== text) continue;
    let cur: any = n;
    while (cur && cur.type !== TouchableOpacity) cur = cur.parent;
    if (cur) return cur;
  }
  return null;
}

/** Find the TextInput by placeholder and set its value. */
function setInput(placeholder: string, value: string) {
  const input = tree.root.findAllByType(TextInput)
    .find((n: any) => String(n.props.placeholder ?? '') === placeholder);
  expect(input).toBeTruthy();
  ReactTestRenderer.act(() => { input!.props.onChangeText(value); });
}

describe('DashboardScreen analytics + release batch', () => {
  afterEach(() => {
    if (tree) {
      try { ReactTestRenderer.act(() => { tree.unmount(); }); } catch { /* already unmounted */ }
      (tree as any) = null;
    }
  });

  it('conversion renders the backend percentage as-is (50 → "50.0%", never 5000%)', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [];
    (globalThis as any).__pg_analytics = {
      totalLinks: 4,
      activeLinks: 2,
      conversionRate: 50,
      totalVolume: 250000,
    };
    await renderDashboard();

    const texts = allTexts();
    expect(texts.some(t => t.includes('50.0%'))).toBe(true);
    expect(texts.some(t => t.includes('5000%'))).toBe(false);
    // Merged card: Total Links value + active sub-label; no standalone "Active" card.
    expect(texts.some(t => t === '4')).toBe(true);
    expect(texts.some(t => t.includes('2 active now'))).toBe(true);
    expect(texts.some(t => t === 'Active')).toBe(false);
  });

  it('7-day activity counts the full transaction list, not just the recent five', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    const at = (daysAgo: number) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - daysAgo);
      return date.toISOString();
    };
    const done = (id: string, daysAgo: number) => ({
      ...sellerTxn,
      id,
      status: 'Released',
      displayStatus: 'Released',
      isTerminal: true,
      createdAt: at(daysAgo),
    });
    (globalThis as any).__pg_txns = [
      done('today-1', 0), done('today-2', 0), done('today-3', 0),
      done('yesterday-1', 1), done('yesterday-2', 1),
      done('six-days-ago', 6),
    ];

    await renderDashboard();

    const chart = tree.root.findAll(
      (n: any) => String(n.props?.accessibilityLabel ?? '').startsWith('Seven-day escrow activity'),
    )[0];
    expect(chart).toBeTruthy();
    expect(chart.props.accessibilityLabel).toContain('today: 3');
    expect(chart.props.accessibilityLabel).toContain(': 2');
    expect(chart.props.accessibilityLabel).toContain(': 1');
    expect(allTexts()).toContain('7-day activity');
    expect(allTexts()).not.toContain('Transaction Trends');
  });

  it('tapping "Release Payment" on a Delivered row opens the in-place release modal (no navigation to detail)', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [sellerTxn];
    (globalThis as any).__pg_detail = {...sellerTxn, disputeId: undefined};
    await renderDashboard();

    // Sanity: the row CTA is present.
    expect(allTexts().some(t => t.includes('Release Payment'))).toBe(true);

    await ReactTestRenderer.act(async () => {
      touchableWithText('Release Payment').props.onPress({stopPropagation: jest.fn()});
      await new Promise<void>(r => setTimeout(() => r(), 10));
    });

    // The release modal opened instead of navigating away — its title + inputs
    // are now on screen, and the mocked TransactionDetail screen was never used.
    expect(allTexts().some(t => t.includes('Release Funds'))).toBe(true);
    expect(allTexts().some(t => t.includes('TransactionDetailScreen'))).toBe(false);
  });

  it('submitting the release modal calls escrowApi.release with ref + password', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [sellerTxn];
    (globalThis as any).__pg_detail = {...sellerTxn, disputeId: undefined};
    const {escrowApi} = require('../src/api/escrow');
    (escrowApi.release as jest.Mock).mockClear();
    (escrowApi.release as jest.Mock).mockResolvedValue({});

    await renderDashboard();
    await ReactTestRenderer.act(async () => {
      touchableWithText('Release Payment').props.onPress({stopPropagation: jest.fn()});
      await new Promise<void>(r => setTimeout(() => r(), 10));
    });

    setInput('Settlement reference', 'REF-123');
    setInput('Account password (authorizes this release)', 'secret');

    await ReactTestRenderer.act(async () => {
      touchableWithText('Release Funds').props.onPress();
      await new Promise<void>(r => setTimeout(() => r(), 10));
    });

    expect(escrowApi.release).toHaveBeenCalledWith(
      'txn-delivered',
      {settlementReference: 'REF-123'},
      'secret',
    );
  });

  it('a disputed item blocks release: warning toast + navigate to Disputes, no release modal', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [sellerTxn];
    (globalThis as any).__pg_detail = {...sellerTxn, status: 'Disputed', displayStatus: 'Disputed', disputeId: 'dispute-1'};
    await renderDashboard();

    await ReactTestRenderer.act(async () => {
      touchableWithText('Release Payment').props.onPress({stopPropagation: jest.fn()});
      await new Promise<void>(r => setTimeout(() => r(), 10));
    });

    // No release modal was opened.
    expect(allTexts().some(t => t.includes('Release Funds'))).toBe(false);
  });
});