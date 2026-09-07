import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  HttpTransportType,
  LogLevel,
} from '@microsoft/signalr';
import {getDefaultBaseUrl, resolveApiBaseUrl} from '../utils/network';
import {SecureStorage} from '../utils/storage';

/** Live message pushed by the dispute-chat hub (R7). */
export interface LiveDisputeMessage {
  id: string;
  senderId: string;
  message: string;
  isAdminMessage: boolean;
  createdAt: string;
  flagged?: boolean;
  flaggedReason?: string | null;
}

export interface DisputeChatHandlers {
  onNewMessage?: (message: LiveDisputeMessage) => void;
  onTyping?: (senderId: string, isTyping: boolean) => void;
  onLocked?: () => void;
  onFlagged?: (messageId: string, reason?: string) => void;
  onError?: (error: string) => void;
}

/**
 * Real-time dispute conversation (R7). Unlike the app-wide signalrService
 * (transaction + notification hubs), this connection is scoped to one dispute
 * detail screen: connect/join on screen focus, leave/stop on blur. Long polling
 * transport keeps it reliable through the Dev Tunnel (same rationale as the
 * notification hub). Every failure degrades silently — the screen keeps its
 * existing REST send + refresh behaviour as the fallback.
 */
class DisputeChatServiceClass {
  private hub: HubConnection | null = null;
  private disputeId: string | null = null;
  private handlers: DisputeChatHandlers = {};
  private stopping = false;

  get live(): boolean {
    return this.hub?.state === HubConnectionState.Connected && !!this.disputeId;
  }

  async connect(disputeId: string, handlers: DisputeChatHandlers): Promise<void> {
    this.handlers = handlers;
    this.stopping = false;

    if (this.disputeId && this.disputeId !== disputeId) {
      await this.leave();
    }
    this.disputeId = disputeId;

    if (!this.hub) {
      const baseUrl = (await resolveApiBaseUrl()) || getDefaultBaseUrl();
      const hub = new HubConnectionBuilder()
        .withUrl(`${baseUrl}/hubs/dispute-chat`, {
          accessTokenFactory: async () => (await SecureStorage.getAuthToken()) ?? '',
          transport: HttpTransportType.LongPolling,
        })
        .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
        // Default 30s server timeout can trip over a slow tunnel frame even when
        // the socket is healthy — 60s = 4x the 15s keep-alive (SignalR guidance).
        .withServerTimeout(60000)
        .configureLogging(LogLevel.Warning)
        .build();

      hub.on('NewMessage', (raw: any) => {
        const m = this.normalizeMessage(raw);
        if (m?.id) this.handlers.onNewMessage?.(m);
      });
      hub.on('userTyping', (raw: any) => {
        const senderId = String(raw?.senderId ?? raw?.SenderId ?? '');
        if (!senderId) return;
        this.handlers.onTyping?.(senderId, !!(raw?.isTyping ?? raw?.IsTyping ?? false));
      });
      hub.on('chat:locked', () => {
        this.handlers.onLocked?.();
      });
      hub.on('messageFlagged', (raw: any) => {
        const id = raw?.messageId ?? raw?.MessageId ?? null;
        const reason = raw?.flaggedReason ?? raw?.FlaggedReason ?? undefined;
        if (id) this.handlers.onFlagged?.(String(id), reason);
      });
      hub.on('Error', (err: string) => {
        this.handlers.onError?.(String(err ?? ''));
      });

      hub.onreconnected(async () => {
        if (this.disputeId && this.hub?.state === HubConnectionState.Connected) {
          try {
            await this.hub.invoke('JoinDisputeGroup', this.disputeId);
          } catch {}
        }
      });
      hub.onclose(() => {
        // Automatic reconnect handles transient drops; nothing to do here.
      });

      this.hub = hub;
    }

    try {
      await this.hub.start();
      if (this.hub.state === HubConnectionState.Connected && this.disputeId) {
        await this.hub.invoke('JoinDisputeGroup', this.disputeId);
      }
    } catch {
      // Unreachable/offline — REST fallback covers the screen.
    }
  }

  async send(disputeId: string, message: string): Promise<void> {
    if (!this.live || !this.hub) {
      throw new Error('Not connected');
    }
    await this.hub.invoke('SendMessage', disputeId, message);
  }

  async setTyping(disputeId: string, isTyping: boolean): Promise<void> {
    if (this.live && this.hub) {
      try {
        await this.hub.invoke('Typing', disputeId, isTyping);
      } catch {}
    }
  }

  /** Leaves the dispute group and stops the connection (screen blur / unmount). */
  async leave(): Promise<void> {
    const hub = this.hub;
    const disputeId = this.disputeId;
    this.disputeId = null;
    if (hub && hub.state === HubConnectionState.Connected && disputeId) {
      try {
        await hub.invoke('LeaveDisputeGroup', disputeId);
      } catch {}
    }
  }

  async disconnect(): Promise<void> {
    this.stopping = true;
    this.handlers = {};
    await this.leave();
    const hub = this.hub;
    this.hub = null;
    if (hub) {
      try {
        await hub.stop();
      } catch {}
    }
    this.stopping = false;
  }

  private normalizeMessage(raw: any): LiveDisputeMessage | null {
    if (!raw) return null;
    const createdAt = raw?.createdAt ?? raw?.CreatedAt ?? new Date().toISOString();
    const senderId = String(raw?.senderId ?? raw?.SenderId ?? '');
    if (!senderId) return null;
    return {
      id: String(raw?.id ?? raw?.Id ?? ''),
      senderId,
      message: String(raw?.message ?? raw?.Message ?? ''),
      isAdminMessage: !!(raw?.isAdminMessage ?? raw?.IsAdminMessage ?? false),
      createdAt,
      flagged: !!(raw?.flagged ?? raw?.Flagged ?? false),
      flaggedReason: raw?.flaggedReason ?? raw?.FlaggedReason ?? null,
    };
  }
}

// Singleton — one dispute chat connection at a time.
export const disputeChatService = new DisputeChatServiceClass();
