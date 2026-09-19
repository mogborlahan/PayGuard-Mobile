import {API_BASE_URL, getLivenessUrl, getReadinessUrl} from './network';

// The URL resolver persists discovered URLs via ./storage (AsyncStorage in
// production). Mocking it lets each test control the cached URL and the
// user-set override.
jest.mock('./storage', () => ({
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

const originalFetch = global.fetch;
const originalEnvUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

/**
 * Load a fresh copy of ./network with EXPO_PUBLIC_API_BASE_URL set, since the
 * module snapshots the env var at import time. Returns the module plus the
 * freshly-mocked storage it was wired to.
 */
function loadNetworkModule(envUrl: string | undefined) {
  jest.resetModules();
  if (envUrl === undefined) {
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  } else {
    process.env.EXPO_PUBLIC_API_BASE_URL = envUrl;
  }
  const network = require('./network') as typeof import('./network');
  const {SecureStorage} = require('./storage') as {SecureStorage: MockedStorage};
  return {network, storage: SecureStorage};
}

/**
 * Stub fetch so liveness probes against the listed base URLs succeed and every
 * other host looks unreachable (the same shape as a device off the server's LAN).
 * Any request that is not a liveness probe throws, which pins discovery to the
 * dependency-free endpoint instead of /api/health/ready.
 */
function mockReachableHosts(reachable: Record<string, boolean>) {
  global.fetch = jest.fn(async (input: any) => {
    const url = typeof input === 'string' ? input : String(input?.url ?? '');
    const livenessSuffix = '/api/health';
    if (!url.endsWith(livenessSuffix)) {
      throw new TypeError(`Unexpected fetch: ${url}`);
    }
    const baseUrl = url.slice(0, -livenessSuffix.length);
    if (reachable[baseUrl]) {
      return {ok: true, status: 200, json: async () => ({})};
    }
    throw new TypeError('Network request failed');
  }) as any;
}

describe('network configuration', () => {
  it('uses a normalized configured base URL', () => {
    expect(API_BASE_URL).not.toMatch(/\/$/);
  });

  it('builds the discovery probe from the dependency-free liveness endpoint', () => {
    expect(getLivenessUrl()).toBe(`${API_BASE_URL}/api/health`);
  });

  it('keeps the readiness endpoint available for full diagnostics', () => {
    expect(getReadinessUrl()).toBe(`${API_BASE_URL}/api/health/ready`);
  });
});

describe('resolveApiBaseUrl', () => {
  afterEach(() => {
    global.fetch = originalFetch;
    delete (global as any).RTCPeerConnection;
    if (originalEnvUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalEnvUrl;
    }
    jest.resetModules();
  });

  it('uses the configured URL when it is reachable', async () => {
    mockReachableHosts({'http://192.168.0.160:5001': true});
    const {network, storage} = loadNetworkModule('http://192.168.0.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.0.160:5001');
    expect(storage.setApiBaseUrl).not.toHaveBeenCalled();
  });

  it('accepts a server whose dependencies are down (liveness, not readiness)', async () => {
    // Readiness 503s while Postgres/Redis are degraded, yet the API can still serve
    // dependency-free endpoints (the consent contract). Discovery must trust
    // liveness — probing readiness here would discard a usable server and fall back
    // to the unreachable env URL.
    global.fetch = jest.fn(async (input: any) => {
      const url = typeof input === 'string' ? input : String(input?.url ?? '');
      if (url === 'http://192.168.0.160:5001/api/health') {
        return {ok: true, status: 200, json: async () => ({})};
      }
      if (url.endsWith('/api/health/ready')) {
        return {ok: false, status: 503, json: async () => ({})};
      }
      throw new TypeError(`Unexpected fetch: ${url}`);
    }) as any;

    const {network, storage} = loadNetworkModule('http://192.168.1.160:5001');
    storage.getApiBaseUrl.mockResolvedValue('http://192.168.0.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.0.160:5001');
  });

  it('falls back to the cached URL when the configured LAN IP is stale', async () => {
    // DHCP moved the host PC: the .env value no longer answers, but the URL
    // discovered on a previous launch still does.
    mockReachableHosts({'http://192.168.0.160:5001': true});
    const {network, storage} = loadNetworkModule('http://192.168.1.160:5001');
    storage.getApiBaseUrl.mockResolvedValue('http://192.168.0.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.0.160:5001');
  });

  it('rediscovers the API server on the LAN when the configured IP is stale', async () => {
    // No usable cache either — the device IP comes from WebRTC ICE candidates and
    // the host PC is then found on the swept /24.
    mockReachableHosts({'http://192.168.3.2:5001': true});

    class FakePeerConnection {
      onicecandidate: ((event: any) => void) | null = null;
      createDataChannel() {}
      async createOffer() {
        setTimeout(
          () =>
            this.onicecandidate?.({
              candidate: {candidate: 'candidate:1 1 UDP 1 192.168.3.2 5000 typ host'},
            }),
          0,
        );
        return {};
      }
      async setLocalDescription() {}
      close() {}
    }
    (global as any).RTCPeerConnection = FakePeerConnection;

    const {network, storage} = loadNetworkModule('http://192.168.1.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.3.2:5001');
    expect(storage.setApiBaseUrl).toHaveBeenCalledWith('http://192.168.3.2:5001');
  });

  it('recovers via the emulator host alias when the configured IP is stale', async () => {
    // 10.0.2.2 is the Android emulator's gateway to the host PC. When .env holds a
    // stale LAN IP the configured URL is no longer that alias, so discovery has to
    // probe it explicitly — otherwise an emulator has no candidate left.
    mockReachableHosts({'http://10.0.2.2:5001': true});
    const {network} = loadNetworkModule('http://192.168.1.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://10.0.2.2:5001');
  });

  it('keeps the configured URL as a last resort when nothing is reachable', async () => {
    mockReachableHosts({});
    const {network} = loadNetworkModule('http://192.168.1.160:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.1.160:5001');
  });

  it('prefers the user-set override without probing, even if the env URL is fine', async () => {
    mockReachableHosts({'http://192.168.0.160:5001': true});
    const {network, storage} = loadNetworkModule('http://192.168.0.160:5001');
    storage.getApiBaseUrlOverride.mockResolvedValue('http://10.0.0.9:5001');

    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://10.0.0.9:5001');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('setApiBaseUrlOverride', () => {
  afterEach(() => {
    global.fetch = originalFetch;
    if (originalEnvUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalEnvUrl;
    }
    jest.resetModules();
  });

  it('persists a normalized override and returns it from the next resolution', async () => {
    mockReachableHosts({});
    const {network, storage} = loadNetworkModule('http://192.168.1.160:5001');

    await network.setApiBaseUrlOverride('http://10.0.0.9:5001/');
    expect(storage.setApiBaseUrlOverride).toHaveBeenCalledWith('http://10.0.0.9:5001');

    storage.getApiBaseUrlOverride.mockResolvedValue('http://10.0.0.9:5001');
    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://10.0.0.9:5001');
  });

  it('clears the override back to automatic discovery', async () => {
    mockReachableHosts({});
    const {network, storage} = loadNetworkModule('http://192.168.1.160:5001');

    await network.setApiBaseUrlOverride(null);

    expect(storage.setApiBaseUrlOverride).toHaveBeenCalledWith('');
    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.1.160:5001');
  });
});
