/**
 * Tests for the global lockdown status in src/api/client.ts.
 *
 * Lockdown is *inferred* from a single 503 response, so the flag has to be
 * cleared when the server proves it is healthy again — previously it was only
 * ever set to `active: true`, leaving the banner on screen for the whole
 * session after an admin lifted the lockdown.
 */
jest.mock('../src/utils/network', () => ({
  getDefaultBaseUrl: jest.fn(() => 'http://localhost:5001'),
  resolveApiBaseUrl: jest.fn(async () => 'http://localhost:5001'),
}));

import axios from 'axios';
import {
  globalLockdownStatus,
  onLockdownChange,
  dismissLockdown,
  getApiClient,
  refreshLockdownStatus,
  LOCKDOWN_TTL_MS,
} from '../src/api/client';

/** The handler pair our client registered, so responses can be driven directly. */
async function responseHandlers(): Promise<{fulfilled: any; rejected: any}> {
  const client = await getApiClient();
  const handlers = (client.interceptors.response as any).handlers;
  return handlers[handlers.length - 1];
}

function lockdownError() {
  return {
    isAxiosError: true,
    config: {headers: {}},
    response: {
      status: 503,
      data: {errorCode: 'LOCKDOWN', message: 'System lockdown is active.'},
    },
    message: 'Request failed with status code 503',
  };
}

describe('lockdown status lifecycle', () => {
  beforeEach(() => {
    dismissLockdown();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('flags lockdown when the server returns a lockdown 503', async () => {
    const {rejected} = await responseHandlers();

    await expect(rejected(lockdownError())).rejects.toBeTruthy();
    expect(globalLockdownStatus.active).toBe(true);
  });

  it('notifies listeners when a lockdown is detected', async () => {
    const {rejected} = await responseHandlers();
    const seen: boolean[] = [];
    const unsubscribe = onLockdownChange(s => seen.push(s.active));

    await expect(rejected(lockdownError())).rejects.toBeTruthy();

    unsubscribe();
    expect(seen).toEqual([true]);
  });

  it('does NOT clear the flag just because some other request succeeded', async () => {
    const {fulfilled, rejected} = await responseHandlers();

    await expect(rejected(lockdownError())).rejects.toBeTruthy();
    expect(globalLockdownStatus.active).toBe(true);

    // A non-gated call succeeding proves nothing about the lockdown: clearing here made
    // the banner vanish seconds after a poll had correctly reported it.
    fulfilled({status: 200, data: {ok: true}});

    expect(globalLockdownStatus.active).toBe(true);
  });

  it('clears only when the status poll reports it is over', async () => {
    const {rejected} = await responseHandlers();
    await expect(rejected(lockdownError())).rejects.toBeTruthy();

    jest.spyOn(axios, 'get').mockResolvedValue({data: {active: false, aspects: []}} as never);
    await refreshLockdownStatus();

    expect(globalLockdownStatus.active).toBe(false);
  });

  it('expires on its own so a quiet client cannot stay stuck in lockdown', async () => {
    jest.useFakeTimers();
    const {rejected} = await responseHandlers();

    await expect(rejected(lockdownError())).rejects.toBeTruthy();
    expect(globalLockdownStatus.active).toBe(true);

    jest.advanceTimersByTime(LOCKDOWN_TTL_MS + 1);

    expect(globalLockdownStatus.active).toBe(false);
  });

  it('dismissLockdown clears the shared status, not just the banner', async () => {
    const {rejected} = await responseHandlers();
    await expect(rejected(lockdownError())).rejects.toBeTruthy();

    dismissLockdown();

    // Dismissing the banner locally used to leave the global flag set, so the
    // banner reappeared on the next mount.
    expect(globalLockdownStatus).toEqual({active: false, aspects: []});
  });
});

/**
 * The status endpoint is the authoritative source: a 503 can only reveal that a
 * lockdown exists, never that it was lifted.
 */
describe('server-reported lockdown status', () => {
  beforeEach(() => {
    dismissLockdown();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockStatusEndpoint(payload: unknown) {
    return jest.spyOn(axios, 'get').mockResolvedValue({data: payload} as never);
  }

  it('reports the aspects the server is restricting', async () => {
    mockStatusEndpoint({active: true, global: false, aspects: ['registration', 'releases']});

    const status = await refreshLockdownStatus();

    expect(status?.aspects).toEqual(['registration', 'releases']);
    expect(globalLockdownStatus.active).toBe(true);
    expect(globalLockdownStatus.aspects).toEqual(['registration', 'releases']);
    expect(globalLockdownStatus.message).toContain('registration');
    expect(globalLockdownStatus.global).toBe(false);
  });

  it('marks a global lockdown as system-wide', async () => {
    mockStatusEndpoint({active: true, global: true, aspects: []});

    await refreshLockdownStatus();

    expect(globalLockdownStatus.global).toBe(true);
    expect(globalLockdownStatus.aspects).toEqual(['system']);
    expect(globalLockdownStatus.message).toContain('global lockdown');
  });

  it('clears a lockdown that the server no longer reports', async () => {
    const {rejected} = await responseHandlers();
    await expect(rejected(lockdownError())).rejects.toBeTruthy();
    expect(globalLockdownStatus.active).toBe(true);

    mockStatusEndpoint({active: false, global: false, aspects: []});
    await refreshLockdownStatus();

    expect(globalLockdownStatus.active).toBe(false);
  });

  it('ignores a non-JSON body instead of reading it as "no lockdown"', async () => {
    // A server without this endpoint answers with its SPA fallback HTML, which must not
    // be mistaken for an "all clear".
    mockStatusEndpoint('<!DOCTYPE html><html><body>not the status payload</body></html>');

    const status = await refreshLockdownStatus();

    expect(status).toBeNull();
    expect(globalLockdownStatus.active).toBe(false);
  });

  it('keeps the last known state when the status endpoint is unreachable', async () => {
    const {rejected} = await responseHandlers();
    await expect(rejected(lockdownError())).rejects.toBeTruthy();

    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    const status = await refreshLockdownStatus();

    expect(status).toBeNull();
    // An unreachable endpoint proves nothing, so the banner is left alone.
    expect(globalLockdownStatus.active).toBe(true);
  });
});
