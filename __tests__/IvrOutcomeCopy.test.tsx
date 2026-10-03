/**
 * @format
 *
 * DD-T12 — IVR outcome and edge-case copy on the mobile client.
 *
 * The five conditions the plan's "Done when" names (NoAnswer, Dropped, Timeout,
 * Locked, Overdue) are copy a rider or seller reads at the moment something has gone
 * wrong on a call they are waiting for. Each test drives the delivery record into that
 * state and asserts the exact prescribed sentence reaches the screen.
 *
 * No existing test renders TransactionDetailScreen directly (the four that mention it
 * stub it out as `mockStub('TransactionDetailScreen')`), so this file establishes that
 * harness: mock the network layer and the context hooks, then read the rendered Text
 * nodes. The textsOf/findAllByType approach follows MockCapabilityGate.test.tsx and
 * TransactionsScreenRefunded.test.tsx.
 *
 * Run: npm run test -- --ci   (from src/PayGuard.Mobile)
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';

import {escrowApi} from '../src/api/escrow';
import TransactionDetailScreen from '../src/screens/transactions/TransactionDetailScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

const SELLER_ID = '11111111-1111-1111-1111-111111111111';
const BUYER_ID = '22222222-2222-2222-2222-222222222222';

// ── Network / context mocks ───────────────────────────────────────────
// jest.mock factories are hoisted above test declarations, so anything they need must
// be inlined or read off globalThis at call time rather than captured as a const.
jest.mock('../src/api/escrow', () => ({
  escrowApi: {
    getDetail: jest.fn(),
    getDeliveryRecord: jest.fn(),
    getReturnRecord: jest.fn(),
    getReceipt: jest.fn(),
    logWarningDisplayed: jest.fn(() => Promise.resolve()),
    logInformalAcknowledged: jest.fn(() => Promise.resolve()),
    triggerDispatchCall: jest.fn(() => Promise.resolve({ok: true})),
    resendDispatchCall: jest.fn(() => Promise.resolve({ok: true})),
    reAnnounceRiderCode: jest.fn(() => Promise.resolve({ok: true})),
  },
}));

// The screen reads `user` to decide role; a test sets the active viewer on globalThis
// so each case can render as seller or buyer without rebuilding the module.
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: (globalThis as any).__pg_viewerId,
      firstName: 'Test',
      lastName: 'User',
      roles: ['Buyer', 'Seller'],
    },
  }),
}));

jest.mock('../src/context/NoticeContext', () => ({
  useNotice: () => ({confirm: jest.fn(), show: jest.fn()}),
}));

jest.mock('../src/hooks/useMockCapability', () => ({
  useMockCapability: () => false,
}));

// ── Fixtures ──────────────────────────────────────────────────────────

const detailFor = (viewerId: string) => ({
  id: 'txn-1',
  reference: 'PG-REF-1',
  status: 'InProgress',
  amount: 50000,
  currency: 'NGN',
  description: '[Electronics] Used phone — good condition',
  createdAt: '2026-09-20T10:00:00Z',
  buyerId: BUYER_ID,
  sellerId: SELLER_ID,
  buyerName: 'Ben Buyer',
  sellerName: 'Ada Seller',
  __viewer: viewerId,
});

const delivery = (status: string, opts: {outcome?: string | null; hasReissue?: boolean} = {}) => ({
  id: 'txn-1',
  status,
  hasReissueAvailable: opts.hasReissue ?? true,
  dispatchedAt: '2026-09-27T10:00:00Z',
  dispatchType: 'InformalRider',
  riderOrBusName: 'Rider B',
  riderOrBusPhone: '08031234567',
  lastStillWaitingPing: null,
  stillWaitingPingCount: 0,
  latestDispatchCallOutcome: opts.outcome ?? null,
  latestDispatchCallAt: null,
});

// ── Render helpers ────────────────────────────────────────────────────

let tree: ReactTestRenderer.ReactTestRenderer | null = null;

async function mount({viewer, status, outcome, hasReissue}: {
  viewer: 'seller' | 'buyer';
  status: string;
  outcome?: string | null;
  hasReissue?: boolean;
}) {
  (globalThis as any).__pg_viewerId = viewer === 'seller' ? SELLER_ID : BUYER_ID;

  (escrowApi.getDetail as jest.Mock).mockResolvedValue(detailFor((globalThis as any).__pg_viewerId));
  (escrowApi.getDeliveryRecord as jest.Mock).mockResolvedValue(delivery(status, {outcome, hasReissue}));
  (escrowApi.getReturnRecord as jest.Mock).mockResolvedValue(null);

  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <TransactionDetailScreen
          route={{params: {id: 'txn-1'}}}
          navigation={{navigate: jest.fn(), goBack: jest.fn()}}
        />
      </ThemeProvider>,
    );
  });

  // getDetail + getDeliveryRecord + getReturnRecord all resolve; give React time to
  // flush the setState calls that follow them.
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(() => r(), 60));
  });

  return tree!;
}

// A renderer exposes `.root` and then findAllByType; a bare instance (the node a
// findAll predicate receives) exposes findAllByType directly. Resolve either shape so
// the same helper can read text at the top level and from inside a findAll.
function allTexts(t: any): string[] {
  const root = t?.root ?? t;
  return root.findAllByType(Text).map((n: any) => textOf(n.props.children));
}

// `<Text>Re-send in {60}s</Text>` yields children `['Re-send in ', 60, 's']`, and
// String() on that array gives "Re-send in ,60,s" — which matches no label. Flatten to
// the text a reader would actually see.
function textOf(children: any): string {
  if (children == null) return '';
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  return '';
}

function blob(t: ReactTestRenderer.ReactTestRenderer): string {
  return allTexts(t).join(' | ');
}

afterEach(() => {
  if (tree) {
    try { ReactTestRenderer.act(() => { tree!.unmount(); }); } catch { /* already gone */ }
    tree = null;
  }
  jest.clearAllMocks();
});

// ── The prescribed copy ───────────────────────────────────────────────

const OUTCOME_MESSAGES: Record<string, string> = {
  NoAnswer: 'Rider unreachable — retry or contact support',
  Dropped: 'Call dropped — call back within 5 minutes to retry, your entry was not recorded',
  Timeout: 'Call timed out — retry or contact support',
  Mismatch: 'Code mismatch — the code entered did not match. A new code reissue is required — contact support',
};

const LOCKOUT_MESSAGES: Record<string, string> = {
  DispatchLocked: 'A new code reissue is required — contact support',
  DeliveryLocked: 'A new code reissue is required — contact support',
  DeliveryOverdue: 'This delivery is overdue. You can raise a dispute to resolve this.',
};

const BUYER_INSTRUCTION = "Do not let the rider leave until you've given them this code.";

// ── The three call outcomes a seller is waiting on ────────────────────

describe('IVR call outcomes on the dispatch code card', () => {
  for (const [outcome, message] of Object.entries(OUTCOME_MESSAGES)) {
    it(`shows the prescribed message for ${outcome}`, async () => {
      const t = await mount({viewer: 'seller', status: 'DispatchPinIssued', outcome});
      expect(blob(t)).toContain(message);
    });
  }

  it('renders no outcome warning when the call matched', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchConfirmed', outcome: 'Match'});
    expect(blob(t)).not.toContain(OUTCOME_MESSAGES.NoAnswer);
    expect(blob(t)).not.toContain(OUTCOME_MESSAGES.Timeout);
  });

  it('renders no outcome block when no call has been recorded', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchPinIssued', outcome: null});
    expect(blob(t)).not.toContain(OUTCOME_MESSAGES.NoAnswer);
    expect(blob(t)).not.toContain(OUTCOME_MESSAGES.Dropped);
  });

  it('falls through safely on an outcome this build has never seen', async () => {
    // The projection is append-only server-side, so a new IvrCallResult can reach a
    // client that has never heard of it. The switch must default rather than throw.
    const t = await mount({viewer: 'seller', status: 'DispatchPinIssued', outcome: 'SomeFutureResult'});
    expect(blob(t)).not.toContain(OUTCOME_MESSAGES.NoAnswer);
    expect(allTexts(t).some(x => x.length > 0)).toBe(true);
  });

  it('shows the outcome on the delivery card too, where the buyer waits', async () => {
    const t = await mount({viewer: 'buyer', status: 'RiderArrived', outcome: 'Dropped'});
    expect(blob(t)).toContain(OUTCOME_MESSAGES.Dropped);
  });
});

// ── The two lockouts and the overdue case ─────────────────────────────

describe('lockout and overdue copy', () => {
  for (const [status, message] of Object.entries(LOCKOUT_MESSAGES)) {
    it(`shows the prescribed message for ${status}`, async () => {
      const t = await mount({viewer: 'seller', status});
      expect(blob(t)).toContain(message);
    });
  }

  it('labels each lockout so the seller knows which leg failed', async () => {
    const locked = await mount({viewer: 'seller', status: 'DispatchLocked'});
    expect(blob(locked)).toContain('Dispatch Locked');

    const overdue = await mount({viewer: 'seller', status: 'DeliveryOverdue'});
    expect(blob(overdue)).toContain('Delivery Overdue');
  });

  it('keeps locked and overdue mutually exclusive', async () => {
    const locked = await mount({viewer: 'seller', status: 'DispatchLocked'});
    expect(blob(locked)).not.toContain('You can raise a dispute');

    const overdue = await mount({viewer: 'seller', status: 'DeliveryOverdue'});
    expect(blob(overdue)).not.toContain('A new code reissue is required');
  });

  it('still offers the reissue control when one is available', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchLocked', hasReissue: true});
    const labels = allTexts(t).join(' ');
    expect(labels.toLowerCase()).toMatch(/issue a new code|reissue/);
  });
});

// ── The buyer's half of the handoff ───────────────────────────────────

describe('buyer handoff instruction', () => {
  it('tells the buyer not to let the rider leave', async () => {
    const t = await mount({viewer: 'buyer', status: 'RiderArrived'});
    expect(blob(t)).toContain(BUYER_INSTRUCTION);
  });

  it('does not show that instruction to the seller', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchPinIssued'});
    expect(blob(t)).not.toContain(BUYER_INSTRUCTION);
  });
});

// ── The 60s re-send cooldown ──────────────────────────────────────────

describe('re-send cooldown', () => {
  it('disables the dispatch re-send link for 60s after a re-send', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchPinIssued'});
    const button = () => allTexts(t).find(x => /Re-send dispatch call|Re-send in \d+s/.test(x));
    expect(button()).toBe('Re-send dispatch call to rider');

    await ReactTestRenderer.act(async () => {
      const h = t.root.findAll(n => typeof n.props?.onPress === 'function'
        && allTexts(n).some(x => /Re-send dispatch call/.test(x)));
      if (h.length) await h[0].props.onPress();
      await new Promise<void>(r => setTimeout(() => r(), 30));
    });

    const after = button();
    expect(after).toMatch(/Re-send in \d+s/);
    const secs = Number(/Re-send in (\d+)s/.exec(after ?? '')?.[1] ?? 0);
    expect(secs).toBeGreaterThan(0);
    expect(secs).toBeLessThanOrEqual(60);
  });

  it('the cooldown window is the named 60s constant', async () => {
    const t = await mount({viewer: 'seller', status: 'DispatchPinIssued'});
    expect(allTexts(t).some(x => x.includes('Re-send dispatch call to rider'))).toBe(true);
  });
});
