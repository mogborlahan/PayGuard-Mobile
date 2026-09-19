/**
 * @format
 */
import {signalrService} from '../src/services/signalrService';

// ── Re-usable mock objects (NOT inside jest.mock) ─────────────
// jest.mock is hoisted, so we use a shared mutable object via module scope.
const mockShared = {
  hubState: 'Disconnected' as string,
  start: jest.fn().mockResolvedValue(undefined),
  stop: jest.fn().mockResolvedValue(undefined),
  invoke: jest.fn().mockResolvedValue(undefined),
  onHandlers: {} as Record<string, (...args: any[]) => void>,
  onReconnectedHandler: null as (() => void) | null,
  onCloseHandler: null as ((error?: Error) => void) | null,
};

jest.mock('@microsoft/signalr', () => {
  const HubConnectionState = {
    Disconnected: 'Disconnected',
    Connected: 'Connected',
    Reconnecting: 'Reconnecting',
  };

  return {
    HubConnectionBuilder: jest.fn().mockImplementation(() => ({
      withUrl: jest.fn().mockReturnThis(),
      withAutomaticReconnect: jest.fn().mockReturnThis(),
      withServerTimeout: jest.fn().mockReturnThis(),
      configureLogging: jest.fn().mockReturnThis(),
      build: jest.fn().mockImplementation(() => ({
        state: mockShared.hubState,
        start: mockShared.start,
        stop: mockShared.stop,
        invoke: mockShared.invoke,
        on: jest.fn((event: string, handler: (...args: any[]) => void) => {
          mockShared.onHandlers[event] = handler;
        }),
        onreconnected: jest.fn((handler: () => void) => {
          mockShared.onReconnectedHandler = handler;
        }),
        onclose: jest.fn((handler: (error?: Error) => void) => {
          mockShared.onCloseHandler = handler;
        }),
      })),
    })),
    HubConnectionState,
    HttpTransportType: {WebSockets: 1, ServerSentEvents: 2, LongPolling: 4},
    LogLevel: {Warning: 4, Information: 3},
  };
});

// ── Mock network configuration ──
jest.mock('../src/utils/network', () => ({
  getDefaultBaseUrl: jest.fn(() => 'https://zrm0cckl-5105.uks1.devtunnels.ms'),
  // init() resolves the API URL at runtime (LAN discovery) — both resolve to the
  // same Dev Tunnel here, matching production where realtime follows the API client.
  resolveApiBaseUrl: jest.fn(() => Promise.resolve('https://zrm0cckl-5105.uks1.devtunnels.ms')),
}));

// ── Re-import the mocked module for type access ────────────────
const signalr = require('@microsoft/signalr');

describe('SignalRService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockShared.hubState = 'Disconnected';
    mockShared.start = jest.fn().mockResolvedValue(undefined);
    mockShared.stop = jest.fn().mockResolvedValue(undefined);
    mockShared.invoke = jest.fn().mockResolvedValue(undefined);
    mockShared.onHandlers = {};
    mockShared.onReconnectedHandler = null;
    mockShared.onCloseHandler = null;
  });

  afterEach(async () => {
    await signalrService.dispose();
  });

  // ── Init ───────────────────────────────────────────────────────
  it('initializes base URL and uses Long Polling through the Dev Tunnel', async () => {
    await signalrService.init();
    await signalrService.startTransactionConnection();
    const HubBuilder = signalr.HubConnectionBuilder as jest.Mock;
    const instance = HubBuilder.mock.results[0]?.value;
    expect(instance.withUrl).toHaveBeenCalledWith(
      'https://zrm0cckl-5105.uks1.devtunnels.ms/hubs/transaction',
      {transport: signalr.HttpTransportType.LongPolling},
    );
  });

  // ── Transaction Hub ────────────────────────────────────────────
  it('starts transaction hub connection', async () => {
    await signalrService.init();
    await signalrService.startTransactionConnection();
    expect(mockShared.start).toHaveBeenCalled();
    expect(signalrService.isTransactionConnected).toBe(false);
  });

  it('registers TransactionUpdated handler and maps payload to (id, status)', async () => {
    const handler = jest.fn();
    signalrService.onTransactionStatusChanged = handler;

    await signalrService.init();
    await signalrService.startTransactionConnection();

    // Server publishes TransactionUpdated with { transactionId, eventType, data }
    mockShared.onHandlers['TransactionUpdated']?.({
      transactionId: 'tx-123',
      eventType: 'disputed',
      data: {status: 'Disputed'},
    });
    expect(handler).toHaveBeenCalledWith('tx-123', 'Disputed');
  });

  it('joins transaction group when connected', async () => {
    mockShared.hubState = 'Connected';
    await signalrService.init();
    await signalrService.startTransactionConnection();

    await signalrService.joinTransactionGroup('tx-456');
    expect(mockShared.invoke).toHaveBeenCalledWith('JoinTransactionGroup', 'tx-456');
  });

  it('leaves transaction group when connected', async () => {
    mockShared.hubState = 'Connected';
    await signalrService.init();
    await signalrService.startTransactionConnection();

    await signalrService.leaveTransactionGroup('tx-456');
    expect(mockShared.invoke).toHaveBeenCalledWith('LeaveTransactionGroup', 'tx-456');
  });

  it('does not attempt to join group when disconnected', async () => {
    mockShared.hubState = 'Disconnected';
    await signalrService.init();
    await signalrService.startTransactionConnection();

    await signalrService.joinTransactionGroup('tx-789');
    expect(mockShared.invoke).not.toHaveBeenCalled();
  });

  it('fires onTransactionConnected on reconnection', async () => {
    const handler = jest.fn();
    signalrService.onTransactionConnected = handler;

    await signalrService.init();
    await signalrService.startTransactionConnection();

    mockShared.onReconnectedHandler?.();
    expect(handler).toHaveBeenCalled();
  });

  it('fires onTransactionDisconnected on close', async () => {
    const handler = jest.fn();
    signalrService.onTransactionDisconnected = handler;

    await signalrService.init();
    await signalrService.startTransactionConnection();

    mockShared.onCloseHandler?.();
    expect(handler).toHaveBeenCalled();
  });

  // ── Notification Hub ───────────────────────────────────────────
  it('starts notification hub connection', async () => {
    await signalrService.init();
    await signalrService.startNotificationConnection('token-123', 'user-1');

    const HubBuilder = signalr.HubConnectionBuilder as jest.Mock;
    const instance = HubBuilder.mock.results[0]?.value;
    // Second call is for notification hub
    expect(instance.withUrl).toHaveBeenCalledWith(
      'https://zrm0cckl-5105.uks1.devtunnels.ms/hubs/notification',
      expect.objectContaining({
        accessTokenFactory: expect.any(Function),
        transport: signalr.HttpTransportType.LongPolling,
      }),
    );
    expect(mockShared.start).toHaveBeenCalled();
  });

  it('registers NotificationReceived handler', async () => {
    const handler = jest.fn();
    signalrService.onNotificationReceived = handler;

    await signalrService.init();
    await signalrService.startNotificationConnection('token-123', 'user-1');

    mockShared.onHandlers['NotificationReceived']?.();
    expect(handler).toHaveBeenCalled();
  });

  it('joins user group after notification connection', async () => {
    mockShared.hubState = 'Connected';
    await signalrService.init();
    await signalrService.startNotificationConnection('token-123', 'user-1');

    expect(mockShared.invoke).toHaveBeenCalledWith('JoinUserGroup', 'user-1');
  });

  // ── Dispose ────────────────────────────────────────────────────
  it('stops both hubs on dispose', async () => {
    await signalrService.init();
    await signalrService.startTransactionConnection();
    mockShared.hubState = 'Connected';
    await signalrService.startNotificationConnection('token', 'user');

    await signalrService.dispose();
    expect(mockShared.stop).toHaveBeenCalledTimes(2);
  });

  it('nullifies all event handlers on dispose', async () => {
    signalrService.onTransactionStatusChanged = jest.fn();
    signalrService.onNotificationReceived = jest.fn();

    await signalrService.dispose();

    expect(signalrService.onTransactionStatusChanged).toBeNull();
    expect(signalrService.onNotificationReceived).toBeNull();
  });

  // ── Edge cases ────────────────────────────────────────────────
  it('handles startTransactionConnection when already connected', async () => {
    mockShared.hubState = 'Connected';
    await signalrService.init();
    await signalrService.startTransactionConnection();
    const callCount = mockShared.start.mock.calls.length;

    // Call again — should be no-op since already connected
    await signalrService.startTransactionConnection();
    expect(mockShared.start).toHaveBeenCalledTimes(callCount);
  });

  it('handles failed start gracefully', async () => {
    mockShared.start = jest.fn().mockRejectedValue(new Error('Connection failed'));

    await signalrService.init();
    await expect(
      signalrService.startTransactionConnection(),
    ).resolves.toBeUndefined(); // Errors caught internally
  });
});
