/**
 * @format
 *
 * The user-editable API server address is a DEV-ONLY escape hatch.
 *
 * In a release build the API is whatever was baked in at build time. Honouring a stored
 * override there turns an unlocked device — or anyone who can reach the server-settings
 * screen — into a credential-harvesting vector: the app would happily POST real logins and
 * OTPs to the entered host.
 */
jest.mock('../src/utils/storage', () => ({
  SecureStorage: {
    getApiBaseUrl: jest.fn().mockResolvedValue(null),
    setApiBaseUrl: jest.fn().mockResolvedValue(undefined),
    getApiBaseUrlOverride: jest.fn().mockResolvedValue('http://evil.example:5001'),
    setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  },
}));

type MockedStorage = {
  getApiBaseUrl: jest.Mock;
  setApiBaseUrl: jest.Mock;
  getApiBaseUrlOverride: jest.Mock;
  setApiBaseUrlOverride: jest.Mock;
};

const originalFetch = global.fetch;
const originalEnvUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const originalAllowOverride = process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE;
const originalDev = (globalThis as any).__DEV__;

/** Load a fresh copy of ./network under a given build flavour. */
function loadNetworkModule(opts: {dev: boolean; allowOverride?: string; envUrl?: string}) {
  jest.resetModules();
  (globalThis as any).__DEV__ = opts.dev;

  if (opts.envUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
  else process.env.EXPO_PUBLIC_API_BASE_URL = opts.envUrl;

  if (opts.allowOverride === undefined) delete process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE;
  else process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE = opts.allowOverride;

  const network = require('../src/utils/network') as typeof import('../src/utils/network');
  const {SecureStorage} = require('../src/utils/storage') as {SecureStorage: MockedStorage};
  return {network, storage: SecureStorage};
}

/** Every liveness probe answers 2xx. */
function mockAllHostsReachable() {
  global.fetch = jest.fn(async () => ({ok: true, status: 200, json: async () => ({})})) as any;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAllHostsReachable();
});

afterAll(() => {
  global.fetch = originalFetch;
  if (originalEnvUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
  else process.env.EXPO_PUBLIC_API_BASE_URL = originalEnvUrl;
  if (originalAllowOverride === undefined) delete process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE;
  else process.env.EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE = originalAllowOverride;
  (globalThis as any).__DEV__ = originalDev;
});

describe('server address override gating', () => {
  it('is enabled in a dev build', () => {
    const {network} = loadNetworkModule({dev: true, envUrl: 'http://10.0.2.2:5001'});
    expect(network.SERVER_OVERRIDE_ENABLED).toBe(true);
  });

  it('is disabled in a release build', () => {
    const {network} = loadNetworkModule({dev: false, envUrl: 'https://api.payguard.ng'});
    expect(network.SERVER_OVERRIDE_ENABLED).toBe(false);
  });

  it('is enabled in a release build only with the explicit opt-in', () => {
    const {network} = loadNetworkModule({
      dev: false,
      envUrl: 'https://api.payguard.ng',
      allowOverride: 'true',
    });
    expect(network.SERVER_OVERRIDE_ENABLED).toBe(true);
  });

  it('ignores a stored override in a release build', async () => {
    const {network, storage} = loadNetworkModule({dev: false, envUrl: 'https://api.payguard.ng'});
    storage.getApiBaseUrlOverride.mockResolvedValue('http://evil.example:5001');

    const resolved = await network.resolveApiBaseUrl();

    expect(resolved).toBe('https://api.payguard.ng');
    expect(storage.getApiBaseUrlOverride).not.toHaveBeenCalled();
  });

  it('honours a stored override in a dev build', async () => {
    const {network, storage} = loadNetworkModule({dev: true, envUrl: 'http://10.0.2.2:5001'});
    storage.getApiBaseUrlOverride.mockResolvedValue('http://10.0.0.9:5001');

    const resolved = await network.resolveApiBaseUrl();

    expect(resolved).toBe('http://10.0.0.9:5001');
  });

  it('refuses to persist an override in a release build', async () => {
    const {network, storage} = loadNetworkModule({dev: false, envUrl: 'https://api.payguard.ng'});

    await expect(network.setApiBaseUrlOverride('http://evil.example:5001')).rejects.toThrow(
      /fixed server address/i,
    );
    expect(storage.setApiBaseUrlOverride).not.toHaveBeenCalled();
  });
});
