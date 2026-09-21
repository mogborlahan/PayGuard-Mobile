/**
 * @format
 *
 * Discovery must not cry wolf when the configured URL has merely gone stale.
 *
 * A build-time LAN address (EXPO_PUBLIC_API_BASE_URL=http://192.168.0.160:5001) stops answering as
 * soon as DHCP moves the host PC, so on a real device this path runs on every launch — and it runs
 * *successfully*, because discovery then finds the server. Logging it via console.warn made LogBox
 * surface "[Network] Env URL unreachable — scanning for a working API server…" as if something were
 * broken, every single launch, which is exactly the noise that trains people to ignore warnings.
 *
 * It stays a warn for the case that genuinely is a failure: nothing reachable at all.
 */
jest.mock('../src/utils/storage', () => ({
  SecureStorage: {
    getApiBaseUrl: jest.fn().mockResolvedValue(null),
    setApiBaseUrl: jest.fn().mockResolvedValue(undefined),
    getApiBaseUrlOverride: jest.fn().mockResolvedValue(null),
    setApiBaseUrlOverride: jest.fn().mockResolvedValue(undefined),
  },
}));

type NetworkModule = typeof import('../src/utils/network');

const originalFetch = global.fetch;
const originalEnvUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

function loadNetworkModule(envUrl: string | undefined): NetworkModule {
  jest.resetModules();
  if (envUrl === undefined) {
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
  } else {
    process.env.EXPO_PUBLIC_API_BASE_URL = envUrl;
  }
  return require('../src/utils/network') as NetworkModule;
}

/** Liveness probes to a listed base URL succeed; everything else looks unreachable. */
function mockReachableHosts(reachable: Record<string, boolean>) {
  global.fetch = jest.fn(async (input: any) => {
    const url = typeof input === 'string' ? input : String(input?.url ?? '');
    const suffix = '/api/health';
    if (!url.endsWith(suffix)) throw new TypeError(`Unexpected fetch: ${url}`);
    const baseUrl = url.slice(0, -suffix.length);
    if (reachable[baseUrl]) return {ok: true, status: 200, json: async () => ({})};
    throw new TypeError('Network request failed');
  }) as any;
}

describe('discovery logging', () => {
  afterEach(() => {
    global.fetch = originalFetch;
    delete (global as any).RTCPeerConnection;
    if (originalEnvUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalEnvUrl;
    }
    jest.resetModules();
    jest.restoreAllMocks();
  });

  it('logs a stale configured URL instead of warning, when discovery then succeeds', async () => {
    // The emulator host alias answers — i.e. discovery worked — while the configured LAN address
    // is dead, which is the everyday case on a physical device.
    mockReachableHosts({'http://10.0.2.2:5001': true});
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const network = loadNetworkModule('http://192.168.0.160:5001');
    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://10.0.2.2:5001');

    const logged = log.mock.calls.map(args => args.join(' ')).join('\n');
    expect(logged).toContain('Configured API URL unreachable');

    // The point of the test: nothing was reported as a problem.
    expect(warn).not.toHaveBeenCalled();
  });

  it('still warns when no server can be found at all', async () => {
    mockReachableHosts({});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});

    const network = loadNetworkModule('http://192.168.0.160:5001');
    await expect(network.resolveApiBaseUrl()).resolves.toBe('http://192.168.0.160:5001');

    const warned = warn.mock.calls.map(args => args.join(' ')).join('\n');
    expect(warned).toContain('No reachable API server found');
  });
});

