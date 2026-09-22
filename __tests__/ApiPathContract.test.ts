/**
 * @format
 *
 * API path contract.
 *
 * Every controller on PayGuard.Web sits behind VersionPrefixConvention, which
 * rewrites `api/x` -> `api/v1/x` for all controllers except PayguardWebhook and
 * Health. A client path that forgets the `v1` segment is a silent production
 * 404: axios rejects, the screen shows a generic failure, and nothing fails the
 * build. That already happened to four calls (payments, the mock-flow escrow
 * helpers, and score-appeal) while the sibling call two lines above used the
 * versioned path, so it is invisible to inspection.
 *
 * The only unversioned paths allowed are the handful the server declares with an
 * absolute `~/api/...` template, which the convention deliberately skips.
 */
import * as fs from 'fs';
import * as path from 'path';

import {getApiClient} from '../src/api/client';
import {paymentsApi} from '../src/api/payments';
import {escrowApi} from '../src/api/escrow';
import {scoreAppealApi} from '../src/api/trustScore';

jest.mock('../src/api/client', () => ({
  getApiClient: jest.fn(),
  resetApiClient: jest.fn(),
}));

// get/post must resolve {data} — each api function destructures it immediately.
const mockClient = {
  get: jest.fn().mockResolvedValue({data: {}}),
  post: jest.fn().mockResolvedValue({data: {}}),
};

(getApiClient as jest.Mock).mockResolvedValue(mockClient);

const TX = '11111111-1111-1111-1111-111111111111';

describe('paymentsApi — versioned gateway paths', () => {
  beforeEach(() => jest.clearAllMocks());

  it('initialize / verify / getByTransaction / virtual accounts all hit /api/v1/payments', async () => {
    await paymentsApi.initialize({
      transactionId: TX,
      amount: 50000,
      currency: 'NGN',
      email: 'buyer@example.com',
    });
    await paymentsApi.verify('ref-1');
    await paymentsApi.getByTransaction(TX);
    await paymentsApi.assignVirtualAccount({
      email: 'buyer@example.com',
      firstName: 'Bola',
      lastName: 'Ade',
    });
    await paymentsApi.getVirtualAccount();

    expect(mockClient.post.mock.calls.map(c => c[0])).toEqual([
      '/api/v1/payments/initialize',
      '/api/v1/payments/verify',
      '/api/v1/payments/virtual-account/assign',
    ]);
    expect(mockClient.get.mock.calls.map(c => c[0])).toEqual([
      `/api/v1/payments/${TX}`,
      '/api/v1/payments/virtual-account',
    ]);
  });
});

describe('escrowApi mock-flow helpers — versioned like mockCreate', () => {
  beforeEach(() => jest.clearAllMocks());

  it('every mock step posts to /api/v1/mock/{id}/…', async () => {
    await escrowApi.mockFund(TX);
    await escrowApi.mockDispatch(TX);
    await escrowApi.mockConfirmDelivery(TX);
    await escrowApi.mockRelease(TX);
    await escrowApi.mockDispute(TX);
    await escrowApi.mockResolveDispute(TX, 'seller');
    await escrowApi.mockReturn(TX);
    await escrowApi.mockRefund(TX);

    expect(mockClient.post.mock.calls.map(c => c[0])).toEqual([
      `/api/v1/mock/${TX}/fund`,
      `/api/v1/mock/${TX}/dispatch`,
      `/api/v1/mock/${TX}/confirm-delivery`,
      `/api/v1/mock/${TX}/release`,
      `/api/v1/mock/${TX}/dispute`,
      `/api/v1/mock/${TX}/resolve-dispute`,
      `/api/v1/mock/${TX}/return`,
      `/api/v1/mock/${TX}/refund`,
    ]);
  });
});

describe('scoreAppealApi — path and body match the server record', () => {
  beforeEach(() => jest.clearAllMocks());

  it('appeal posts {eventId, statement} to /api/v1/trust-score/appeals', async () => {
    // ScoreAppealController is [Route("api/trust-score/appeals")]; the body property
    // is `statement` (CreateScoreAppealRequest). Sending `reason` bound eventId and
    // left statement null, so every appeal 400'd on the 10-char minimum.
    await scoreAppealApi.appeal('evt-1', 'The delivery was confirmed on time.');

    const [url, body] = mockClient.post.mock.calls[0];
    expect(url).toBe('/api/v1/trust-score/appeals');
    expect(body).toEqual({
      eventId: 'evt-1',
      statement: 'The delivery was confirmed on time.',
    });
    expect(body).not.toHaveProperty('reason');
  });
});

describe('no unversioned /api path in the api layer (silent-404 guard)', () => {
  // Server routes declared with an absolute `~/api/...` template — VersionPrefixConvention
  // only rewrites templates starting with "api/", so these are correct unversioned.
  const ALLOWED_UNVERSIONED = [
    '/api/trust-score/me',
    '/api/users/${userId}/trust-badge',
  ];

  it('every /api literal carries the v1 segment unless explicitly allowed', () => {
    const apiDir = path.join(__dirname, '..', 'src', 'api');
    const offenders: string[] = [];
    let scanned = 0;

    for (const file of fs.readdirSync(apiDir).filter(f => f.endsWith('.ts'))) {
      const source = fs.readFileSync(path.join(apiDir, file), 'utf8');
      for (const match of source.matchAll(/['"`](\/api\/[^'"`\s]*)/g)) {
        const ref = match[1];
        scanned++;
        if (ref.startsWith('/api/v1/')) continue;
        if (ALLOWED_UNVERSIONED.some(a => ref.startsWith(a))) continue;
        offenders.push(`${file}: ${ref}`);
      }
    }

    // Guard against a vacuous pass (e.g. the api dir moving): the scan must find
    // the whole endpoint surface, not an empty set of literals.
    expect(scanned).toBeGreaterThan(20);
    expect(offenders).toEqual([]);
  });
});
