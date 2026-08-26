import {parseDescription, progressFor, isRefundedTxn} from '../src/utils/transaction';

describe('parseDescription', () => {
  it('extracts the item name, stripping category and detailed description', () => {
    const p = parseDescription('[Electronics] iPhone 14 Pro — barely used, 256GB');
    expect(p.category).toBe('Electronics');
    expect(p.text).toBe('iPhone 14 Pro — barely used, 256GB');
    expect(p.name).toBe('iPhone 14 Pro');
  });

  it('handles plain descriptions with no category or separator', () => {
    const p = parseDescription('MacBook Air');
    expect(p.category).toBeNull();
    expect(p.text).toBe('MacBook Air');
    expect(p.name).toBe('MacBook Air');
  });

  it('returns dashes for empty or missing input', () => {
    expect(parseDescription(undefined)).toEqual({category: null, text: '-', name: '-'});
    expect(parseDescription(null)).toEqual({category: null, text: '-', name: '-'});
    expect(parseDescription('')).toEqual({category: null, text: '-', name: '-'});
  });

  it('keeps the full item text when there is no detailed-description separator', () => {
    const p = parseDescription('[Vehicles] Toyota Corolla');
    expect(p.category).toBe('Vehicles');
    expect(p.name).toBe('Toyota Corolla');
  });

  it('falls back gracefully for category-only strings', () => {
    const p = parseDescription('[Electronics]');
    expect(p.category).toBe('Electronics');
    expect(p.name).toBe('-');
  });
});

describe('progressFor', () => {
  it('returns expected progress for known statuses', () => {
    expect(progressFor('AwaitingFunding')).toBe(20);
    expect(progressFor('Funded')).toBe(30);
    expect(progressFor('Released')).toBe(100);
  });

  // 'Dispatched' is the backend displayStatus headline for any funded/in-progress
  // txn with an active delivery record — it must map to the same lifecycle point
  // as InProgress, NOT fall back to the 5% floor (which makes a dispatched
  // transaction's progress bar/card look nearly empty).
  it('maps the Dispatched displayStatus to the InProgress lifecycle point', () => {
    expect(progressFor('Dispatched')).toBe(50);
  });

  it('returns a small floor for unknown statuses', () => {
    expect(progressFor('Whatever')).toBe(5);
    expect(progressFor(undefined)).toBe(5);
  });
});

describe('isRefundedTxn', () => {
  it('treats an explicit Refunded status as refunded', () => {
    expect(isRefundedTxn({status: 'Refunded'})).toBe(true);
    expect(isRefundedTxn({status: 'Refunded', displayStatus: 'Refunded'})).toBe(true);
  });

  // The internal payout states surface as displayStatus "Refunded" while status
  // stays PayoutInitiated/PayoutSettled/PayoutFailed — all must be archived rows.
  it.each(['PayoutInitiated', 'PayoutSettled', 'PayoutFailed'])(
    'treats the %s payout state (displayStatus Refunded) as refunded',
    status => {
      expect(isRefundedTxn({status, displayStatus: 'Refunded'})).toBe(true);
    },
  );

  it('treats a non-null refundedAt as refunded regardless of status label', () => {
    expect(isRefundedTxn({status: 'PayoutInitiated', refundedAt: '2026-08-06T10:00:00Z'})).toBe(true);
  });

  it('prefers displayStatus when it disagrees with status', () => {
    // displayStatus is the backend headline — when it says Refunded the row is archived.
    expect(isRefundedTxn({status: 'Released', displayStatus: 'Refunded'})).toBe(true);
  });

  it('returns false for active and other terminal statuses', () => {
    expect(isRefundedTxn({status: 'Funded'})).toBe(false);
    expect(isRefundedTxn({status: 'InProgress', displayStatus: 'Dispatched'})).toBe(false);
    expect(isRefundedTxn({status: 'Released'})).toBe(false);
    expect(isRefundedTxn({status: 'Cancelled'})).toBe(false);
  });

  it('is null/undefined-safe', () => {
    expect(isRefundedTxn({})).toBe(false);
    expect(isRefundedTxn(null as any)).toBe(false);
  });
});
