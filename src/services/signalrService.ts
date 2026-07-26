import {
  HubConnectionBuilder,
  HubConnection,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import {SecureStorage} from '../utils/storage';
import {getDefaultBaseUrl} from '../utils/network';

export type TransactionUpdateHandler = (transactionId: string, newStatus: string) => void;
export type NotificationHandler = () => void;
export type ForceDisconnectHandler = (message: string) => void;

class SignalRServiceClass {
  private transactionHub: HubConnection | null = null;
  private notificationHub: HubConnection | null = null;
  private baseUrl: string = getDefaultBaseUrl();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  // Event listeners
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
    const storedUrl = await SecureStorage.getApiBaseUrl();
    this.baseUrl = storedUrl || getDefaultBaseUrl();
  }

  //  Transaction Hub 
  async startTransactionConnection(): Promise<void> {
    if (this.transactionHub?.state === HubConnectionState.Connected) return;
    if (this.transactionHub) {
      await this.transactionHub.stop();
    }

    this.transactionHub = new HubConnectionBuilder()
      .withUrl(`${this.baseUrl}/hubs/transaction`)
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();

    this.transactionHub.on('TransactionStatusChanged', (transactionId: string, status: string) => {
      this.onTransactionStatusChanged?.(transactionId, status);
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
      this.scheduleReconnect('transaction');
    });

    try {
      await this.transactionHub.start();
    } catch {
      return; // Connection failed; onclose handler will schedule reconnect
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
    if (this.notificationHub) {
      await this.notificationHub.stop();
    }

    this.notificationHub = new HubConnectionBuilder()
      .withUrl(`${this.baseUrl}/hubs/notification`, {
        accessTokenFactory: () => accessToken,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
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
      this.scheduleReconnect('notification', accessToken, userId);
    });

    try {
      await this.notificationHub.start();
    } catch {
      return; // Connection failed; onclose handler will schedule reconnect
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
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(async () => {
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
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.transactionHub) {
      await this.transactionHub.stop();
      this.transactionHub = null;
    }
    if (this.notificationHub) {
      await this.notificationHub.stop();
      this.notificationHub = null;
    }
    this.onTransactionStatusChanged = null;
    this.onNotificationReceived = null;
    this.onForceDisconnect = null;
    this.onTransactionConnected = null;
    this.onTransactionDisconnected = null;
    this.onNotificationConnected = null;
    this.onNotificationDisconnected = null;
  }
}

// Singleton
export const signalrService = new SignalRServiceClass();
