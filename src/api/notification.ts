import {getApiClient} from './client';
import {NotificationResult, NotificationPreference, NotificationDigest} from '../types';

/** Map dot-separated event types to human-readable names */
function formatEventType(eventType: string): string {
  const map: Record<string, string> = {
    'dispute.opened': 'Dispute Opened',
    'dispute.escalated': 'Dispute Under Review',
    'dispute.resolved': 'Dispute Resolved',
    'dispute.dismissed': 'Dispute Dismissed',
    'transaction.created': 'Transaction Created',
    'transaction.funded': 'Transaction Funded',
    'transaction.released': 'Funds Released',
    'transaction.cancelled': 'Transaction Cancelled',
    'transaction.disputed': 'Transaction Disputed',
    'kyc.verified': 'KYC Verified',
    'kyc.rejected': 'KYC Rejected',
    'kyc.pending': 'KYC Pending Review',
    'kyc.expiring': 'KYC Document Expiring',
    'wallet.credited': 'Wallet Credited',
    'wallet.debited': 'Wallet Debited',
    'wallet.frozen': 'Wallet Frozen',
    'delivery.dispatched': 'Item Dispatched',
    'delivery.confirmed': 'Delivery Confirmed',
    'delivery.overdue': 'Delivery Overdue',
    'payment.received': 'Payment Received',
    'payment.sent': 'Payment Sent',
    'payment.link_used': 'Payment Link Used',
    'escrow.expiring': 'Escrow Expiring',
    'admin.broadcast': 'Admin Broadcast',
    '*': 'All Events',
  };
  return map[eventType] || eventType.replace(/\./g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
}

export const notificationApi = {
  async list(
    unreadOnly: boolean = false,
    page: number = 1,
    pageSize: number = 20,
  ): Promise<NotificationResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/notifications', {
      params: {page, pageSize, unreadOnly},
    });
    return data;
  },

  async getUnreadCount(): Promise<number> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/notifications/unread-count');
    return data.count;
  },

  async markAsRead(id: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/notifications/${id}/read`);
  },

  async getPreferences(): Promise<NotificationPreference[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/notifications/preferences');
    // Add displayName to each preference for human-readable rendering
    if (Array.isArray(data)) {
      data.forEach((p: any) => {
        p.displayName = formatEventType(p.eventType || p.EventType);
      });
    }
    return data;
  },

  async setPreference(eventType: string, channel: string, enabled: boolean): Promise<void> {
    const client = await getApiClient();
    await client.put('/api/v1/notifications/preferences', {eventType, channel, isEnabled: enabled});
  },

  async getDigest(): Promise<NotificationDigest> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/notifications/digest');
    return data;
  },
};
