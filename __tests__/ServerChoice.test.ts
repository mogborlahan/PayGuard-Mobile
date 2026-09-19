/**
 * @format
 *
 * A release build must not accept a free-typed server address — but "one hardcoded host or
 * nothing" leaves testers with a dead app if the build-time value is wrong. EXPO_PUBLIC_ALT_SERVERS
 * gives release builds a fixed set to choose from: the trusted hosts are decided at build time,
 * never by whoever holds the device.
 */
jest.mock('../src/utils/storage', () => ({
  SecureStorage: {
    getApiBaseUrl: jest.fn().mockResolvedValue(null),
    setApiBaseUrl: jest.fn().mockResolvedValue(undefined),
    getApiBaseUrlOverride: jest.fn().mockResolvedValue(null),
    setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  },
}));

type MockedStorage = {
  getApiBaseUrl: jest.Mock;
  setApiBaseUrl: jest.Mock;
  getApiBaseUrlOverride: jest.Mock;
  setApiBaseUrlOverride: jest.Mock;
};

const STAGING = 'https://staging.payguard.ng';
const PRODUCTION = 'https://api.payguard.ng';

const originalFetch = global.fetch;
const originalDev = (globalThis as any).__DEV__;
const originalEnv = {
  url: process.env.EXPO_PUBLIC_API_BASE_URL,
  allow: process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE,
  alts: process.env.EXPO_PUBLIC_ALT_SERVERS,
};

function loadNetworkModule(opts: {
  dev: boolean;
  envUrl?: string;
  alts?: string;
  allowOverride?: string;
}) {
  jest.resetModules();
  (globalThis as any).__DEV__ = opts.dev;

  const set = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };

  set('EXPO_PUBLIC_API_BASE_URL', opts.envUrl);
  set('EXPO_PUBLIC_ALT_SERVERS', opts.alts);
  set('EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE', opts.allowOverride);

  const network = require('../src/utils/network') as typeof import('../src/utils/network');
  const {SecureStorage} = require('../src/utils/storage') as {SecureStorage: MockedStorage};
  return {network, storage: SecureStorage};
}

function mockAllHostsReachable() {
  global.fetch = jest.fn(async () => ({ok: true, status: 200, json: async () => ({})})) as any;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAllHostsReachable();
});

afterAll(() => {
  global.fetch = originalFetch;
  (globalThis as any).__DEV__ = originalDev;
  process.env.EXPO_PUBLIC_API_BASE_URL = originalEnv.url;
  process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE = originalEnv.allow;
  process.env.EXPO_PUBLIC_ALT_SERVERS = originalEnv.alts;
});

describe('build-time server list', () => {
  it('is empty (and unusable) when the build did not opt in', () => {
    const {network} = loadNetworkModule({dev: false, envUrl: PRODUCTION});

    expect(network.ALLOWED_SERVER_OVERRIDES).toEqual([]);
    expect(network.SERVER_CHOICE_ENABLED).toBe(false);
    expect(network.SERVER_OVERRIDE_ENABLED).toBe(false);
  });

  it('parses, normalizes and de-duplicates the list', () => {
    const {network} = loadNetworkModule({
      dev: false,
      envUrl: PRODUCTION,
      alts: ` ${STAGING}/ , ${PRODUCTION},${STAGING},not-a-url `,
    });

    expect(network.ALLOWED_SERVER_OVERRIDES).toEqual([STAGING, PRODUCTION]);
    expect(network.SERVER_CHOICE_ENABLED).toBe(true);
    // Choosing from a list must not widen what a release build accepts.
    expect(network.SERVER_OVERRIDE_ENABLED).toBe(false);
  });

  it('honours a stored address that is in the list', async () => {
    const {network, storage} = loadNetworkModule({
      dev: false,
      envUrl: PRODUCTION,
      alts: `${STAGING},${PRODUCTION}`,
    });
    storage.getApiBaseUrlOverride.mockResolvedValue(STAGING);

    expect(await network.resolveApiBaseUrl()).toBe(STAGING);
  });

  it('ignores and clears a stored address that is not in the list', async () => {
    const {network, storage} = loadNetworkModule({
      dev: false,
      envUrl: PRODUCTION,
      alts: `${STAGING},${PRODUCTION}`,
    });
    // e.g. left behind by a dev build on the same device, or written directly to storage.
    storage.getApiBaseUrlOverride.mockResolvedValue('http://evil.example:5001');

    expect(await network.resolveApiBaseUrl()).toBe(PRODUCTION);
    expect(storage.setApiBaseUrlOverride).toHaveBeenCalledWith('');
  });

  it('persists a server from the list', async () => {
    const {network, storage} = loadNetworkModule({
      dev: false,
      envUrl: PRODUCTION,
      alts: `${STAGING},${PRODUCTION}`,
    });

    await network.setApiBaseUrlOverride(STAGING);

    expect(storage.setApiBaseUrlOverride).toHaveBeenCalledWith(STAGING);
  });

  it('refuses an address outside the list', async () => {
    const {network, storage} = loadNetworkModule({
      dev: false,
      envUrl: PRODUCTION,
      alts: `${STAGING},${PRODUCTION}`,
    });

    await expect(network.setApiBaseUrlOverride('http://evil.example:5001')).rejects.toThrow(
      /not one this build is allowed/i,
    );
    expect(storage.setApiBaseUrlOverride).not.toHaveBeenCalled();
  });

  it('still lets a dev build point anywhere', async () => {
    const {network, storage} = loadNetworkModule({dev: true, envUrl: 'http://10.0.2.2:5001'});

    await network.setApiBaseUrlOverride('http://10.0.0.9:5001');

    expect(storage.setApiBaseUrlOverride).toHaveBeenCalledWith('http://10.0.0.9:5001');
  });
});
