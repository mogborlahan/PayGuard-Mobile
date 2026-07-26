import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator,
} from 'react-native';
import {notificationApi} from '../../api/notification';
import {NotificationResult, NotificationPreference} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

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

export default function NotificationsScreen({navigation}: any) {
  const [notifs, setNotifs] = useState<NotificationResult[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);
  const [showPrefs, setShowPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const [n, u] = await Promise.all([
        notificationApi.list(filter === 'unread'),
        notificationApi.getUnreadCount(),
      ]);
      if (mountedRef.current) {
        setNotifs(n);
        setUnreadCount(u);
      }
    } catch {}
  }, [filter]);

  const loadPrefs = useCallback(async () => {
    try {
      const p = await notificationApi.getPreferences();
      if (mountedRef.current) setPrefs(p);
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        await loadData();
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleMarkRead = async (id: string) => {
    try {
      await notificationApi.markAsRead(id);
      setNotifs(prev => prev.map(n => n.id === id ? {...n, isRead: true} : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch {}
  };

  const togglePrefs = () => {
    if (!showPrefs) loadPrefs();
    setShowPrefs(!showPrefs);
  };

  const togglePref = async (eventType: string, channel: string, current: boolean) => {
    try {
      await notificationApi.setPreference(eventType, channel, !current);
      setPrefs(prev => prev.map(p =>
        p.eventType === eventType && p.channel === channel ? {...p, isEnabled: !current} : p
      ));
    } catch {}
  };

  const typeIcon: Record<string, string> = {
    EscrowFunded: '💰', EscrowReleased: '✅', DisputeOpened: '⚠️',
    DisputeResolved: '🔒', KycApproved: '🪪', KycRejected: '❌',
    PaymentReceived: '💳', PaymentSent: '📤', EscrowExpiring: '⏰',
    DeliveryConfirmed: '📦', Welcome: '👋',
  };

  if (loading) return <SkeletonLoader />;

  if (showPrefs) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={togglePrefs}><Text style={styles.back}>← Back to Notifications</Text></TouchableOpacity>
        <Text style={styles.title}>Preferences</Text>
        {prefs.length === 0 ? (
          <EmptyState icon="" title="No preferences" message="Notification preferences will appear here." />
        ) : (
          prefs.map((p, i) => (
            <TouchableOpacity
              key={`${p.eventType}-${p.channel}-${i}`}
              style={styles.prefCard}
              onPress={() => togglePref(p.eventType, p.channel, p.isEnabled)}>
              <View style={styles.prefInfo}>
                <Text style={styles.prefEvent}>
                  {(p as any).displayName || formatEventType(p.eventType)}
                </Text>
                <Text style={styles.prefChannel}>{p.channel}</Text>
              </View>
              <Text style={[styles.prefToggle, p.isEnabled ? styles.prefOn : styles.prefOff]}>
                {p.isEnabled ? 'On' : 'Off'}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>← Back</Text></TouchableOpacity>

      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <View style={styles.badgeRow}>
          <TouchableOpacity style={[styles.filterBtn, filter === 'all' && styles.filterActive]}
            onPress={() => setFilter('all')}>
            <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>All</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.filterBtn, filter === 'unread' && styles.filterActive]}
            onPress={() => setFilter('unread')}>
            <Text style={[styles.filterText, filter === 'unread' && styles.filterTextActive]}>
              Unread {unreadCount > 0 ? `(${unreadCount})` : ''}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.filterBtn, showPrefs && styles.filterActive]}
            onPress={togglePrefs}>
            <Text style={[styles.filterText, showPrefs && styles.filterTextActive]}>Preferences</Text>
          </TouchableOpacity>
        </View>
      </View>

      {notifs.length === 0 ? (
        <EmptyState icon="" title={filter === 'unread' ? 'No unread notifications' : 'No notifications'}
          message="You're all caught up! Notifications about your escrows will appear here." />
      ) : (
        notifs.map(n => (
          <TouchableOpacity key={n.id} style={[styles.notifCard, !n.isRead && styles.unread]}
            onPress={() => !n.isRead && handleMarkRead(n.id)}>
            <View style={styles.notifRow}>
              <Text style={styles.notifIcon}>{typeIcon[n.type] || '🔔'}</Text>
              <View style={styles.notifContent}>
                <Text style={styles.notifSubject}>{n.subject}</Text>
                <Text style={styles.notifBody} numberOfLines={2}>{n.body}</Text>
                <View style={styles.notifMeta}>
                  <Text style={styles.notifTime}>
                    {new Date(n.createdAt).toLocaleDateString('en-US', {
                      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}
                  </Text>
                  {n.channel && <Text style={styles.notifChannel}>{n.channel}</Text>}
                </View>
              </View>
              {!n.isRead && <View style={styles.unreadDot} />}
            </View>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  header: {marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.md},
  badgeRow: {flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap'},
  filterBtn: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: '#30363d'},
  filterActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  filterText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.textSecondary},
  filterTextActive: {color: '#fff'},
  notifCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.sm},
  unread: {borderColor: Colors.accent, borderWidth: 1, backgroundColor: '#1a1f2e'},
  notifRow: {flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start'},
  notifIcon: {fontSize: 24, marginTop: 2},
  notifContent: {flex: 1},
  notifSubject: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginBottom: 2},
  notifBody: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 20},
  notifMeta: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4},
  notifTime: {fontSize: 11, color: Colors.light.textMuted},
  notifChannel: {fontSize: 11, color: Colors.accent, fontWeight: '500'},
  unreadDot: {width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.accent, marginTop: 8},
  prefCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  prefInfo: {flex: 1},
  prefEvent: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text},
  prefChannel: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: 2},
  prefToggle: {fontSize: FontSize.sm, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 4, borderRadius: Radius.pill},
  prefOn: {color: Colors.success, backgroundColor: Colors.successLight},
  prefOff: {color: Colors.light.textMuted, backgroundColor: '#0d1117'},
});
