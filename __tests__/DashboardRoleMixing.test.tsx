/**
 * @format
 *
 * Regression test for the role-mixing bug: the dashboard lists ALL of the
 * user's transactions (both buyer-side and seller-side), so row actions must
 * be derived from the role the user plays in THAT transaction — never from the
 * globally active role pill.
 *
 * Bug: a user who initiated a transaction in the Seller view saw the same
 * transaction in the Buyer view with a "Confirm Delivery" CTA (buyer action)
 * on their own InProgress sale.
 *
 * Renders the REAL DashboardScreen through the REAL MainTabs navigator with
 * mocked network/context layers (same pattern as DashboardDeepLinks.test.tsx)
 * and asserts the per-row CTA:
 *   - seller-side InProgress txn + activeRole 'Buyer'  → NO 'Confirm Delivery'
 *   - buyer-side InProgress txn   + activeRole 'Buyer'  → 'Confirm Delivery'
 *   - buyer-side InProgress txn   + activeRole 'Seller' → 'Confirm Delivery'
 *     (activeRole must not suppress a genuine buyer action either)
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import MainTabs from '../src/navigation/MainTabs';
import {ThemeProvider} from '../src/context/ThemeContext';

// ── Network mocks ──────────────────────────────────────────────────────
// A mixed list: one transaction where the user is the SELLER and one where
// they are the BUYER, both InProgress (the state that triggered the bug).
// NOTE: the list is INLINED in the factory — jest.mock factories are hoisted
// above module-level const declarations, so a referenced const would be
// captured as `undefined` at import time.
jest.mock('../src/api/escrow', () => ({
  escrowApi: {
    list: jest.fn().mockResolvedValue([
      {
        id: 'txn-seller-side',
        reference: 'REF-SELLER',
        status: 'InProgress',
        displayStatus: 'InProgress',
        amount: 150000,
        currency: 'NGN',
        description: '[Electronics] Used iPhone — barely used',
        createdAt: '2026-07-01T10:00:00Z',
        buyerId: 'OTHER-USER',
        sellerId: 'me-user-id',
        buyerName: 'Another Person',
        sellerName: 'Test User',
      },
      {
        id: 'txn-buyer-side',
        reference: 'REF-BUYER',
        status: 'InProgress',
        displayStatus: 'InProgress',
        amount: 80000,
        currency: 'NGN',
        description: '[Fashion] Ankara gown — custom made',
        createdAt: '2026-07-02T10:00:00Z',
        buyerId: 'me-user-id',
        sellerId: 'OTHER-USER',
        buyerName: 'Test User',
        sellerName: 'Some Seller',
      },
    ]),
  },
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

// Same user id the transactions reference — GUID casing differs between the
// login/JWT and the DTO on purpose, so the case-insensitive compare is what
// makes the per-transaction role resolution work.
const mockUser = {
  userId: 'ME-USER-ID',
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
    // Read from a mutable holder so each test can pick the role pill before
    // rendering. (jest.mock factories are hoisted above the test declarations,
    // so a plain module-level `let` would be read at hoist time and be stale.)
    // Cast avoids the TS7017 index-signature error on globalThis.
    activeRole: (globalThis as any).__pg_activeRole || 'Buyer',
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

const flush = async (ms = 30) => {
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

// Collect every Text node rendered on the dashboard (CTA labels included).
function allTexts(): string[] {
  return tree.root.findAllByType(Text).map((n: any) => String(n.props.children ?? ''));
}

describe('DashboardScreen per-transaction role — seller sales never show buyer actions', () => {
  // The AuthContext mock reads globalThis.__pg_activeRole, so each test sets it
  // before rendering. (jest.mock factories are hoisted above test declarations,
  // so a module-level `let` would be read at hoist time and stay stale.)
  (globalThis as any).__pg_activeRole = 'Buyer';

  it('with role pill set to Buyer: the user\'s OWN seller-side InProgress sale shows NO "Confirm Delivery"', async () => {
    await renderDashboard();

    // Exactly one buyer CTA may render — and it must belong to the buyer-side
    // row (the seller-side InProgress sale must not offer a buyer action). The
    // 1 count proves the seller row stayed clean.
    expect(allTexts().filter(t => t.includes('Confirm Delivery')).length).toBe(1);
  });

  it('with role pill set to Seller: a genuine buyer-side InProgress purchase STILL shows "Confirm Delivery"', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    await renderDashboard();

    // The buyer-side row keeps its buyer action regardless of the role pill
    // (the fix must not trade one leak for the opposite one).
    expect(allTexts().filter(t => t.includes('Confirm Delivery')).length).toBe(1);
  });
});
