import {
  HubConnectionBuilder,
  HubConnection,
  HubConnectionState,
  HttpTransportType,
  LogLevel,
} from '@microsoft/signalr';
import {getDefaultBaseUrl, resolveApiBaseUrl} from '../utils/network';

export interface TransactionUpdatePayload {
  transactionId: string;
  eventType: string;
  data: {status?: string; [key: string]: any};
}

export type TransactionUpdateHandler = (transactionId: string, newStatus: string) => void;
export type NotificationHandler = () => void;
export type ForceDisconnectHandler = (message: string) => void;

class SignalRServiceClass {
  private transactionHub: HubConnection | null = null;
  private notificationHub: HubConnection | null = null;
  private baseUrl: string = getDefaultBaseUrl();
  private reconnectTimers: {
    transaction: ReturnType<typeof setTimeout> | null;
    notification: ReturnType<typeof setTimeout> | null;
  } = {transaction: null, notification: null};
  private stopping = new Set<'transaction' | 'notification'>();
  private connecting = new Set<'transaction' | 'notification'>();
  public onTransactionStatusChanged: TransactionUpdateHandler | null = null;
  public onNotificationReceived: NotificationHandler | null = null;
  public onTransactionConnected: (() => void) | null = null;
  public onTransactionDisconnected: (() => void) | null = null;
  public onNotificationConnected: (() => void) | null = null;
  public onNotificationDisconnected: (() => void) | null = null;
  public onForceDisconnect: ForceDisconnectHandler | null = null;

  get isTransactionConnected(): boolean {
    return this.transactionHub?.state === HubConnectionState.Connected;
  }

  get isNotificationConnected(): boolean {
    return this.notificationHub?.state === HubConnectionState.Connected;
  }

  async init(): Promise<void> {
    // Use the runtime-resolved API URL (LAN discovery can pick a different host
    // than the stale .env value — realtime must follow the same server as the
    // API client, otherwise login works but pushes silently fail).
    this.baseUrl = (await resolveApiBaseUrl()) || getDefaultBaseUrl();
  }

  //  Transaction Hub 
  async startTransactionConnection(): Promise<void> {
    if (this.transactionHub?.state === HubConnectionState.Connected) return;
    if (this.connecting.has('transaction')) return; // a start is already in flight — don't stack

    if (this.transactionHub) {
      this.stopping.add('transaction');
      try {
        await this.transactionHub.stop();
      } finally {
        this.stopping.delete('transaction');
      }
    }

    this.transactionHub = new HubConnectionBuilder()
      .withUrl(`${this.baseUrl}/hubs/transaction`, {
        // The Microsoft Dev Tunnel currently negotiates WebSockets but rejects
        // the upgraded socket. Native mobile clients use Long Polling so the
        // connection stays reliable through the tunnel/proxy.
        transport: HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      // Default server timeout is 30s. Over the Dev Tunnel a slow/queued frame can
      // trip it even while the socket is healthy, spamming console errors like
      // "Server timeout elapsed without receiving a message from the server".
      // 60s = 4× the 15s keep-alive, per SignalR guidance, and the onclose
      // reconnection below still recovers a genuinely dead socket.
      .withServerTimeout(60000)
      .configureLogging(LogLevel.Warning)
      .build();

    this.transactionHub.on('TransactionUpdated', (payload: TransactionUpdatePayload) => {
      const txId = payload?.transactionId ?? '';
      const status = payload?.data?.status ?? payload?.eventType ?? '';
      this.onTransactionStatusChanged?.(txId, status);
    });

    // Server-initiated force disconnect (session revoked, concurrent login, admin action)
    this.transactionHub.on('ForceDisconnect', (message: string) => {
      this.onForceDisconnect?.(message);
    });

    this.transactionHub.onreconnected(() => {
      this.onTransactionConnected?.();
    });

    this.transactionHub.onclose(() => {
      this.onTransactionDisconnected?.();
      if (!this.stopping.has('transaction')) this.scheduleReconnect('transaction');
    });

    this.connecting.add('transaction');
    try {
      await this.transactionHub.start();
    } catch {
      return; // Connection failed; onclose handler will schedule reconnect
    } finally {
      this.connecting.delete('transaction');
    }
    this.onTransactionConnected?.();
  }

  async joinTransactionGroup(transactionId: string): Promise<void> {
    if (this.transactionHub?.state === HubConnectionState.Connected) {
      try {
        await this.transactionHub.invoke('JoinTransactionGroup', transactionId);
      } catch {}
    }
  }

  /**
   * Join the user-scoped group on the transaction hub so list/dashboard screens get
   * TransactionUpdated pushes for any of this user's transactions (the server
   * broadcasts to user:{userId} in addition to the per-transaction group).
   */
  async joinTransactionUserGroup(userId: string): Promise<void> {
    if (this.transactionHub?.state === HubConnectionState.Connected) {
      try {
        await this.transactionHub.invoke('JoinUserGroup', userId);
      } catch {}
    }
  }

  async leaveTransactionGroup(transactionId: string): Promise<void> {
    if (this.transactionHub?.state === HubConnectionState.Connected) {
      try {
        await this.transactionHub.invoke('LeaveTransactionGroup', transactionId);
      } catch {}
    }
  }

  //  Notification Hub 
  async startNotificationConnection(accessToken: string, userId: string): Promise<void> {
    if (this.notificationHub?.state === HubConnectionState.Connected) return;
    if (this.connecting.has('notification')) return; // a start is already in flight — don't stack

    if (this.notificationHub) {
      this.stopping.add('notification');
      try {
        await this.notificationHub.stop();
      } finally {
        this.stopping.delete('notification');
      }
    }

    this.notificationHub = new HubConnectionBuilder()
      .withUrl(`${this.baseUrl}/hubs/notification`, {
        accessTokenFactory: () => accessToken,
        transport: HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      // Same 60s server timeout as the transaction hub — see note above.
      .withServerTimeout(60000)
      .configureLogging(LogLevel.Warning)
      .build();

    this.notificationHub.on('NotificationReceived', () => {
      this.onNotificationReceived?.();
    });

    this.notificationHub.onreconnected(() => {
      this.joinUserGroup(userId).catch(() => {});
      this.onNotificationConnected?.();
    });

    this.notificationHub.onclose(() => {
      this.onNotificationDisconnected?.();
      if (!this.stopping.has('notification')) this.scheduleReconnect('notification', accessToken, userId);
    });

    this.connecting.add('notification');
    try {
      await this.notificationHub.start();
    } catch {
      return; // Connection failed; onclose handler will schedule reconnect
    } finally {
      this.connecting.delete('notification');
    }

    await this.joinUserGroup(userId);
    this.onNotificationConnected?.();
  }

  private async joinUserGroup(userId: string): Promise<void> {
    if (this.notificationHub?.state === HubConnectionState.Connected) {
      try {
        await this.notificationHub.invoke('JoinUserGroup', userId);
      } catch {}
    }
  }

  //  Reconnect Logic 
  private scheduleReconnect(
    type: 'transaction' | 'notification',
    accessToken?: string,
    userId?: string,
  ): void {
    const existingTimer = this.reconnectTimers[type];
    if (existingTimer) clearTimeout(existingTimer);
    this.reconnectTimers[type] = setTimeout(async () => {
      this.reconnectTimers[type] = null;
      try {
        if (type === 'transaction') {
          await this.startTransactionConnection();
        } else if (accessToken && userId) {
          await this.startNotificationConnection(accessToken, userId);
        }
      } catch {
        // Will retry via onclose again
      }
    }, 5000);
  }

  //  Cleanup 
  async dispose(): Promise<void> {
    this.stopping.add('transaction');
    this.stopping.add('notification');
    // Halt any in-flight connect so a stop() is never fired while a start() is
    // negotiating (that race produced "connection stopped during negotiation" storms).
    this.connecting.clear();
    for (const type of ['transaction', 'notification'] as const) {
      const timer = this.reconnectTimers[type];
      if (timer) clearTimeout(timer);
      this.reconnectTimers[type] = null;
    }
    const txHub = this.transactionHub;
    this.transactionHub = null;
    const notifHub = this.notificationHub;
    this.notificationHub = null;
    if (txHub) {
      try { await txHub.stop(); } catch {}
    }
    if (notifHub) {
      try { await notifHub.stop(); } catch {}
    }
    this.onTransactionStatusChanged = null;
    this.onNotificationReceived = null;
    this.onForceDisconnect = null;
    this.onTransactionConnected = null;
    this.onTransactionDisconnected = null;
    this.onNotificationConnected = null;
    this.onNotificationDisconnected = null;
    this.stopping.delete('transaction');
    this.stopping.delete('notification');
  }
}

// Singleton
export const signalrService = new SignalRServiceClass();
