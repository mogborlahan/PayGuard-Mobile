/**
 * @format
 *
 * Regression tests for refunded-transaction rows: a refunded transaction is
 * terminal/archived — it must render NO action buttons (no View / Timeline /
 * Dispatch / mock actions), with the View affordance replaced by a disabled
 * "Refunded" tag. The detection reads displayStatus FIRST so the internal
 * payout states (PayoutInitiated/PayoutSettled/PayoutFailed), whose headline
 * still reads "Refunded", are treated as refunded too.
 *
 * Renders the REAL TransactionsScreen with mocked network/context layers
 * (same pattern as DashboardRoleMixing.test.tsx) and asserts the row surface.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import TransactionsScreen from '../src/screens/transactions/TransactionsScreen';
import {ThemeProvider} from '../src/context/ThemeContext';
import {escrowApi} from '../src/api/escrow';

// ── Network / context mocks ───────────────────────────────────────────
// The list is read from a mutable holder at CALL time (jest.mock factories
// are hoisted above test declarations, so a module-level `let` would be
// captured as `undefined` at import time).
jest.mock('../src/api/escrow', () => ({
  escrowApi: {
    list: jest.fn(() => Promise.resolve((globalThis as any).__pg_txns || [])),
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

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    activeRole: (globalThis as any).__pg_activeRole || 'Buyer',
    user: mockUser,
  }),
}));

jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({show: jest.fn()}),
}));

// The timeline modal only fetches when visible; stub it so the test never
// touches its network/API surface.
jest.mock('../src/components/TransactionTimelineModal', () => () => null);

// ── Render helpers ────────────────────────────────────────────────────
let tree: ReactTestRenderer.ReactTestRenderer;

const flush = async (ms = 30) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(() => r(), ms));
  });
};

async function renderList() {
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <TransactionsScreen navigation={{navigate: jest.fn()}} />
      </ThemeProvider>,
    );
  });
  //.loadData() resolves the mock promise, then setTxns/setLoading fire.
  // Give React enough time to flush the async state updates — 30ms is
  // sufficient locally but CI can be slower, so 500ms is safe.
  await flush(500);
}

// Collect every Text node rendered on the list (button labels included).
function allTexts(): string[] {
  return tree.root.findAllByType(Text).map((n: any) => String(n.props.children ?? ''));
}

describe('TransactionsScreen refunded rows — no action buttons, disabled Refunded tag', () => {
  afterEach(() => {
    // Unmount the previous tree to prevent stale .root access in allTexts()
    // when the next test creates a fresh renderer.
    if (tree) {
      try { ReactTestRenderer.act(() => { tree.unmount(); }); } catch { /* already unmounted */ }
      (tree as any) = null;
    }
  });
  // Refunded txn whose raw status is the internal PayoutInitiated state — the
  // displayStatus headline is what makes it a refunded/archived row.
  const refundedTxn = {
    id: 'txn-refunded',
    reference: 'REF-R',
    status: 'PayoutInitiated',
    displayStatus: 'Refunded',
    amount: 50000,
    currency: 'NGN',
    description: '[Electronics] Used phone — good condition',
    createdAt: '2026-07-01T10:00:00Z',
    buyerId: 'ME-USER-ID',
    sellerId: 'OTHER-SELLER',
    buyerName: 'Test User',
    sellerName: 'Other Seller',
  };
  // A normal funded transaction (same seller) — must keep its full action row.
  const fundedTxn = {
    id: 'txn-active',
    reference: 'REF-A',
    status: 'Funded',
    displayStatus: 'Funded',
    amount: 30000,
    currency: 'NGN',
    description: '[Fashion] Ankara gown — custom made',
    createdAt: '2026-07-02T10:00:00Z',
    buyerId: 'OTHER-BUYER',
    sellerId: 'ME-USER-ID',
    buyerName: 'Other Buyer',
    sellerName: 'Test User',
  };

  it('loads both buyer and seller transactions regardless of the active role', async () => {
    (globalThis as any).__pg_activeRole = 'Buyer';
    (globalThis as any).__pg_txns = [refundedTxn, fundedTxn];
    const listMock = escrowApi.list as jest.Mock;
    listMock.mockClear();

    await renderList();

    const texts = allTexts();
    expect(listMock).toHaveBeenCalledWith();
    expect(texts.some(t => t.includes('Used phone'))).toBe(true);
    expect(texts.some(t => t.includes('Ankara gown'))).toBe(true);
  });

  it('seller view: refunded row shows the disabled Refunded tag and NO View/Timeline/Dispatch', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [refundedTxn];
    await renderList();

    const texts = allTexts();
    expect(texts.some(t => t.includes('Refunded'))).toBe(true);
    expect(texts.some(t => /View/.test(t))).toBe(false);
    expect(texts.some(t => t.includes('Timeline'))).toBe(false);
    expect(texts.some(t => t.includes('Dispatch'))).toBe(false);
    expect(texts.some(t => t.includes('Mock'))).toBe(false);
  });

  it('seller view: a funded (non-refunded) row KEEPS its View + Dispatch actions', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    (globalThis as any).__pg_txns = [fundedTxn];
    await renderList();

    const texts = allTexts();
    expect(texts.some(t => /View/.test(t))).toBe(true);
    expect(texts.some(t => t.includes('Dispatch'))).toBe(true);
  });

  it('buyer view: refunded row is not tappable and shows the Refunded tag instead of Status & Timeline', async () => {
    (globalThis as any).__pg_activeRole = 'Buyer';
    // Buyer-side refunded row (user is the buyer).
    (globalThis as any).__pg_txns = [{...refundedTxn, buyerId: 'ME-USER-ID', sellerId: 'OTHER-SELLER'}];
    await renderList();

    const texts = allTexts();
    expect(texts.some(t => t.includes('Refunded'))).toBe(true);
    expect(texts.some(t => t.includes('Status & Timeline'))).toBe(false);
  });

  it('seller view: a row refunded ONLY via refundedAt (raw PayoutSettled status) is still archived', async () => {
    (globalThis as any).__pg_activeRole = 'Seller';
    // No displayStatus override — the refundedAt timestamp alone must archive it.
    (globalThis as any).__pg_txns = [{
      ...refundedTxn,
      status: 'PayoutSettled',
      displayStatus: 'PayoutSettled',
      refundedAt: '2026-08-06T10:00:00Z',
    }];
    await renderList();

    const texts = allTexts();
    expect(texts.some(t => t.includes('Refunded'))).toBe(true);
    expect(texts.some(t => /View/.test(t))).toBe(false);
    expect(texts.some(t => t.includes('Dispatch'))).toBe(false);
  });
});
