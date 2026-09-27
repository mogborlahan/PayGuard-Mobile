import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator, Modal, FlatList,
} from 'react-native';
import {notificationApi} from '../../api/notification';
import {NotificationResult, NotificationPreference} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import {useNotice} from '../../context/NoticeContext';
import {useSnapStrip} from '../../hooks/useSnapStrip';

const EVENT_TYPES = [
  {value: '*', label: 'All Events'},
  {value: 'transaction.created', label: 'Transaction Created'},
  {value: 'transaction.funded', label: 'Transaction Funded'},
  {value: 'transaction.delivered', label: 'Transaction Delivered'},
  {value: 'transaction.released', label: 'Transaction Released'},
  {value: 'dispute.opened', label: 'Dispute Opened'},
  {value: 'dispute.resolved', label: 'Dispute Resolved'},
  {value: 'kyc.verified', label: 'KYC Verified'},
];
const CHANNELS = ['in-app', 'email', 'push'];

function formatEventType(eventType: string): string {
  const map: Record<string, string> = {
    'dispute.opened': 'Dispute Opened', 'dispute.escalated': 'Dispute Under Review',
    'dispute.resolved': 'Dispute Resolved', 'dispute.dismissed': 'Dispute Dismissed',
    'transaction.created': 'Transaction Created', 'transaction.funded': 'Transaction Funded',
    'transaction.released': 'Funds Released', 'transaction.cancelled': 'Transaction Cancelled',
    'transaction.disputed': 'Transaction Disputed', 'kyc.verified': 'KYC Verified',
    'kyc.rejected': 'KYC Rejected', 'kyc.pending': 'KYC Pending Review',
    'kyc.expiring': 'KYC Document Expiring', 'wallet.credited': 'Wallet Credited',
    'wallet.debited': 'Wallet Debited', 'wallet.frozen': 'Wallet Frozen',
    'delivery.dispatched': 'Item Dispatched', 'delivery.confirmed': 'Delivery Confirmed',
    'delivery.overdue': 'Delivery Overdue', 'payment.received': 'Payment Received',
    'payment.sent': 'Payment Sent', 'payment.link_used': 'Payment Link Used',
    'escrow.expiring': 'Escrow Expiring', 'admin.broadcast': 'Admin Broadcast',
    '*': 'All Events',
  };
  return map[eventType] || eventType.replace(/\./g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
}

function typeIcon(type: string | undefined, colors: ThemeTokens) {
  if (type === 'dispute.opened' || type === 'DisputeOpened') return <Icons.Flag size={18} color={Colors.danger} />;
  if (type === 'dispute.resolved' || type === 'DisputeResolved') return <Icons.CheckCircle size={18} color={Colors.success} />;
  if (type === 'kyc.verified' || type === 'KycApproved') return <Icons.Shield size={18} color={Colors.success} />;
  if (type === 'kyc.rejected' || type === 'KycRejected') return <Icons.XCircle size={18} color={Colors.danger} />;
  if (type === 'transaction.funded' || type === 'EscrowFunded') return <Icons.DollarSign size={18} color={Colors.success} />;
  if (type === 'transaction.released' || type === 'EscrowReleased') return <Icons.CheckCircle size={18} color={Colors.success} />;
  if (type === 'payment.received' || type === 'PaymentReceived') return <Icons.DollarSign size={18} color={Colors.success} />;
  if (type === 'payment.sent' || type === 'PaymentSent') return <Icons.Send size={18} color={Colors.warning} />;
  if (type === 'escrow.expiring' || type === 'EscrowExpiring') return <Icons.Clock size={18} color={Colors.warning} />;
  if (type === 'delivery.confirmed' || type === 'DeliveryConfirmed') return <Icons.Check size={18} color={Colors.success} />;
  if (type === 'Welcome') return <Icons.Users size={18} color={Colors.accent} />;
  return <Icons.Notifications size={18} color={colors.textMuted} />;
}

export default function NotificationsScreen({navigation}: any) {
  const notice = useNotice();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [notifs, setNotifs] = useState<NotificationResult[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);
  const [showPrefs, setShowPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showDigest, setShowDigest] = useState(false);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestData, setDigestData] = useState<any>(null);
  const [markingAllRead, setMarkingAllRead] = useState(false);

  // Add preference form
  const [showAddPref, setShowAddPref] = useState(false);
  const [newPrefEvent, setNewPrefEvent] = useState('*');
  const [newPrefChannel, setNewPrefChannel] = useState('in-app');
  const [newPrefEnabled, setNewPrefEnabled] = useState(true);

  const mountedRef = useRef(true);

  // Scroll-snap for the Add-Preference chip strips (event types + channels)
  const eventSnap = useSnapStrip(0);
  const channelSnap = useSnapStrip(0);

  const loadData = useCallback(async () => {
    try {
      const [n, u] = await Promise.all([
        notificationApi.list(filter === 'unread'),
        notificationApi.getUnreadCount(),
      ]);
      if (mountedRef.current) { setNotifs(n); setUnreadCount(u); }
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
      try { await loadData(); } finally { if (mountedRef.current) setLoading(false); }
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => { setRefreshing(true); await loadData(); setRefreshing(false); };

  const handleMarkRead = async (id: string) => {
    try {
      await notificationApi.markAsRead(id);
      setNotifs(prev => prev.map(n => n.id === id ? {...n, isRead: true} : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    const unread = notifs.filter(n => !n.isRead);
    if (unread.length === 0) { notice.info('You\u2019re all caught up', 'No unread notifications.'); return; }
    setMarkingAllRead(true);
    try {
      for (const n of unread) { await notificationApi.markAsRead(n.id); }
      setNotifs(prev => prev.map(n => ({...n, isRead: true})));
      setUnreadCount(0);
    } catch {}
    setMarkingAllRead(false);
  };

  const handleShowDigest = async () => {
    setShowDigest(true);
    setDigestLoading(true);
    try {
      const d = await notificationApi.getDigest();
      if (mountedRef.current) setDigestData(d);
    } catch {}
    if (mountedRef.current) setDigestLoading(false);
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

  const handleAddPref = async () => {
    try {
      await notificationApi.setPreference(newPrefEvent, newPrefChannel, newPrefEnabled);
      await loadPrefs();
      setShowAddPref(false);
      setNewPrefEvent('*');
      setNewPrefChannel('in-app');
      setNewPrefEnabled(true);
    } catch {}
  };

  if (loading) return <SkeletonLoader />;

  // Preferences view
  if (showPrefs) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={togglePrefs} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
              accessibilityRole="button" accessibilityLabel="Go back">
              <Icons.ArrowLeft size={20} color={Colors.accent} />
            </TouchableOpacity>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Preferences</Text>
              <Text style={styles.subtitle}>Choose which events and channels you want to receive</Text>
            </View>
            <TouchableOpacity style={styles.refreshBtn} onPress={() => { loadPrefs(); setShowAddPref(true); }}
              accessibilityRole="button" accessibilityLabel="Add notification preference">
              <Icons.PlusCircle size={18} color={Colors.accent} />
            </TouchableOpacity>
          </View>

          {prefs.length === 0 ? (
            <EmptyState icon="" title="No preferences" message="Notification preferences will appear here. Tap + to add one." />
          ) : (
            prefs.map((p, i) => (
              <TouchableOpacity key={`${p.eventType}-${p.channel}-${i}`}
                style={styles.prefCard}
                onPress={() => togglePref(p.eventType, p.channel, p.isEnabled)}
                accessibilityRole="switch" accessibilityState={{checked: p.isEnabled}}
                accessibilityLabel={`${(p as any).displayName || formatEventType(p.eventType)} via ${p.channel}`}>
                <View style={styles.prefInfo}>
                  <View style={styles.prefEventRow}>
                    <View style={[styles.prefEventBadge, {backgroundColor: Colors.accentLight}]}>
                      <Text style={styles.prefEventText}>{(p as any).displayName || formatEventType(p.eventType)}</Text>
                    </View>
                  </View>
                  <Text style={styles.prefChannel}>{p.channel}</Text>
                </View>
                <Text style={[styles.prefToggle, p.isEnabled ? styles.prefOn : styles.prefOff]}>
                  {p.isEnabled ? 'Enabled' : 'Disabled'}
                </Text>
              </TouchableOpacity>
            ))
          )}

          {/* Add Preference Modal */}
          <Modal visible={showAddPref} transparent animationType="fade" onRequestClose={() => setShowAddPref(false)} accessibilityViewIsModal>
            <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowAddPref(false)}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Icons.PlusCircle size={20} color={Colors.accent} />
                  <Text style={styles.modalTitle}>Add Preference</Text>
                </View>
                <Text style={styles.inputLabel}>Event Type</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}
                  onLayout={e => eventSnap.setViewport(e.nativeEvent.layout.width)}
                  {...eventSnap.snapProps}
                  contentContainerStyle={{paddingRight: eventSnap.contentPad}}>
                  {EVENT_TYPES.map(et => (
                    <TouchableOpacity key={et.value}
                      style={[styles.chip, newPrefEvent === et.value && styles.chipActive]}
                      onPress={() => setNewPrefEvent(et.value)}
                      onLayout={e => eventSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
                      accessibilityRole="button" accessibilityState={{selected: newPrefEvent === et.value}}
                      accessibilityLabel={`Event: ${et.label}`}>
                      <Text style={[styles.chipText, newPrefEvent === et.value && styles.chipTextActive]}>{et.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.inputLabel}>Channel</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}
                  onLayout={e => channelSnap.setViewport(e.nativeEvent.layout.width)}
                  {...channelSnap.snapProps}
                  contentContainerStyle={{paddingRight: channelSnap.contentPad}}>
                  {CHANNELS.map(ch => (
                    <TouchableOpacity key={ch}
                      style={[styles.chip, newPrefChannel === ch && styles.chipActive]}
                      onPress={() => setNewPrefChannel(ch)}
                      onLayout={e => channelSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
                      accessibilityRole="button" accessibilityState={{selected: newPrefChannel === ch}}
                      accessibilityLabel={`Channel: ${ch}`}>
                      <Text style={[styles.chipText, newPrefChannel === ch && styles.chipTextActive]}>{ch}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <TouchableOpacity style={[styles.enableToggle, newPrefEnabled && {backgroundColor: Colors.successLight}]}
                  onPress={() => setNewPrefEnabled(!newPrefEnabled)}
                  accessibilityRole="switch" accessibilityState={{checked: newPrefEnabled}}
                  accessibilityLabel="Enable new preference">
                  <Text style={[styles.enableToggleText, {color: newPrefEnabled ? Colors.success : colors.textMuted}]}>
                    {newPrefEnabled ? 'Enabled' : 'Disabled'}
                  </Text>
                </TouchableOpacity>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowAddPref(false)}
                    accessibilityRole="button" accessibilityLabel="Cancel adding preference">
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalDoneBtn} onPress={handleAddPref}
                    accessibilityRole="button" accessibilityLabel="Add preference">
                    <Icons.Check size={16} color={colors.onAccent} />
                    <Text style={styles.modalDoneText}>Add</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          </Modal>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={notifs}
        keyExtractor={(n: NotificationResult) => n.id}
        initialNumToRender={12}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
        }
        ListHeaderComponent={
          <>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>Stay informed about your transactions</Text>
        </View>
      </View>

      {/* Action Row */}
      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.actionBadge} onPress={handleShowDigest}
          accessibilityRole="button" accessibilityLabel="Show notification digest">
          <Icons.Clock size={14} color={Colors.accent} />
          <Text style={styles.actionBadgeText}>Digest</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBadge} onPress={handleMarkAllRead} disabled={markingAllRead}
          accessibilityRole="button" accessibilityLabel="Mark all notifications as read"
          accessibilityState={{disabled: markingAllRead, busy: markingAllRead}}>
          {markingAllRead ? (
            <ActivityIndicator size="small" color={Colors.success}
              accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          ) : (
            <>
              <Icons.CheckCircle size={14} color={Colors.success} />
              <Text style={[styles.actionBadgeText, {color: Colors.success}]}>Mark All Read</Text>
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBadge} onPress={togglePrefs}
          accessibilityRole="button" accessibilityLabel="Open notification preferences">
          <Icons.Shield size={14} color={colors.textMuted} />
          <Text style={styles.actionBadgeText}>Preferences</Text>
        </TouchableOpacity>
      </View>

      {/* Filter */}
      <View style={styles.filterRow}>
        <TouchableOpacity style={[styles.filterBtn, filter === 'all' && styles.filterActive]}
          onPress={() => setFilter('all')}
          accessibilityRole="button" accessibilityState={{selected: filter === 'all'}} accessibilityLabel="Filter: all notifications">
          <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>All</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.filterBtn, filter === 'unread' && styles.filterActive]}
          onPress={() => setFilter('unread')}
          accessibilityRole="button" accessibilityState={{selected: filter === 'unread'}} accessibilityLabel="Filter: unread notifications">
          <Text style={[styles.filterText, filter === 'unread' && styles.filterTextActive]}>
            Unread {unreadCount > 0 ? `(${unreadCount})` : ''}
          </Text>
        </TouchableOpacity>
      </View>
          </>
        }
        ListEmptyComponent={
          <EmptyState icon="" title={filter === 'unread' ? 'No unread notifications' : 'No notifications'}
            message="You're all caught up! Notifications about your escrows will appear here." />
        }
        renderItem={({item}) => (
          <TouchableOpacity style={[styles.notifCard, !item.isRead && styles.unread]}
            onPress={() => !item.isRead && handleMarkRead(item.id)}
            accessibilityRole="button" accessibilityState={{disabled: item.isRead}}
            accessibilityLabel={item.isRead ? `${item.subject}. Read notification` : `${item.subject}. Unread. Tap to mark as read`}>
            <View style={styles.notifRow}>
              <View style={[styles.notifIconWrap, !item.isRead && styles.notifIconUnread]}>
                {typeIcon(item.type, colors)}
              </View>
              <View style={styles.notifContent}>
                <Text style={styles.notifSubject}>{item.subject}</Text>
                <Text style={styles.notifBody} numberOfLines={2}>{item.body}</Text>
                <View style={styles.notifMeta}>
                  <Text style={styles.notifTime}>
                    {new Date(item.createdAt).toLocaleDateString('en-NG', {
                      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}
                  </Text>
                  <View style={[styles.notifTypeBadge, {backgroundColor: Colors.accentLight}]}>
                    <Text style={styles.notifTypeText}>{item.type?.replace(/\./g, ' ') || 'Info'}</Text>
                  </View>
                </View>
              </View>
              {!item.isRead && <View style={styles.unreadDot} />}
            </View>
          </TouchableOpacity>
        )}
      />

      {/* Digest Modal */}
      <Modal visible={showDigest} transparent animationType="fade" onRequestClose={() => setShowDigest(false)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowDigest(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Clock size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Notification Digest</Text>
            </View>
            {digestLoading ? (
              <ActivityIndicator color={Colors.accent} style={styles.MarginVertical} />
            ) : digestData ? (
              <>
                <Text style={styles.digestUnread}>
                  {digestData.totalUnread} unread notification{digestData.totalUnread !== 1 ? 's' : ''}
                  {digestData.byEventType?.length > 0 ? ` across ${digestData.byEventType.length} categor${digestData.byEventType.length !== 1 ? 'ies' : 'y'}` : ''}
                </Text>
                {digestData.byEventType?.map((item: any, i: number) => (
                  <View key={i} style={styles.digestRow}>
                    <Text style={styles.digestEvent}>{item.label || formatEventType(item.eventType)}</Text>
                    <View style={styles.digestCountWrap}>
                      <Text style={styles.digestCount}>{item.count}</Text>
                    </View>
                  </View>
                ))}
                {(!digestData.byEventType || digestData.byEventType.length === 0) && (
                  <View style={styles.digestEmpty}>
                    <Icons.CheckCircle size={32} color={Colors.success} />
                    <Text style={styles.digestEmptyText}>All caught up! No unread notifications.</Text>
                  </View>
                )}
              </>
            ) : (
              <Text style={styles.digestError}>Could not load digest.</Text>
            )}
            <TouchableOpacity style={styles.modalDoneBtn} onPress={() => setShowDigest(false)}
              accessibilityRole="button" accessibilityLabel="Close digest">
              <Text style={styles.modalDoneText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  enableToggleText: {fontWeight: '600'},
  MarginVertical: { marginVertical: 40 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.md, gap: Spacing.md},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 18},
  refreshBtn: {width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},

  // Action row
  actionRow: {flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md, flexWrap: 'wrap'},
  actionBadge: {flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.pill, paddingVertical: 8, paddingHorizontal: Spacing.md, minHeight: 48,
    justifyContent: 'center',},
  actionBadgeText: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '500',
    textAlign: 'center',},

  // Filter
  filterRow: {flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg},
  filterBtn: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',},
  filterActive: {backgroundColor: Colors.accentLight, borderColor: Colors.accent},
  filterText: {fontSize: FontSize.sm, fontWeight: '500', color: colors.textMuted,
    textAlign: 'center',},
  filterTextActive: {color: Colors.accent},

  // Notifications
  notifCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.sm},
  unread: {borderColor: Colors.accent, backgroundColor: colors.surfaceHover},
  notifRow: {flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start'},
  notifIconWrap: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center'},
  notifIconUnread: {backgroundColor: Colors.accentLight},
  notifContent: {flex: 1},
  notifSubject: {fontSize: FontSize.md, fontWeight: '600', color: colors.text, marginBottom: 2,
    textAlign: 'center',},
  notifBody: {fontSize: FontSize.sm, color: colors.textSecondary, lineHeight: 20,
    textAlign: 'center',},
  notifMeta: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4, alignItems: 'center'},
  notifTime: {fontSize: FontSize.xs2, color: colors.textMuted,
    textAlign: 'center',},
  notifTypeBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2},
  notifTypeText: {fontSize: FontSize.xs2, color: Colors.accent, fontWeight: '600',
    textAlign: 'center',},
  unreadDot: {width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.accent, marginTop: 8},

  // Preferences
  prefCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  prefInfo: {flex: 1},
  prefEventRow: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs},
  prefEventBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2},
  prefEventText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '600'},
  prefChannel: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 2},
  prefToggle: {fontSize: FontSize.sm, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 4, borderRadius: Radius.pill},
  prefOn: {color: Colors.success, backgroundColor: Colors.successLight},
  prefOff: {color: colors.textMuted, backgroundColor: colors.bg},

  // Add preference
  chipScroll: {marginBottom: Spacing.md},
  chip: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1, borderColor: colors.border, marginRight: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',},
  chipActive: {backgroundColor: Colors.accentLight, borderColor: Colors.accent},
  chipText: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '500',
    textAlign: 'center',},
  chipTextActive: {color: Colors.accent, fontWeight: '700'},
  inputLabel: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, marginBottom: 6, marginTop: Spacing.md},
  enableToggle: {backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', marginBottom: Spacing.sm,
    justifyContent: 'center',},

  // Modal
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'center',
    alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: colors.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: colors.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, flex: 1},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: colors.surfaceHover, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center',
    justifyContent: 'center',},
  modalCancelText: {color: colors.textMuted, fontWeight: '600',
    textAlign: 'center',},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6},
  modalDoneText: {color: colors.onAccent, fontWeight: '700',
    textAlign: 'center',},

  // Digest
  digestUnread: {fontSize: FontSize.md, color: colors.textSecondary, marginBottom: Spacing.lg},
  digestRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border},
  digestEvent: {fontSize: FontSize.sm, color: colors.text, fontWeight: '500'},
  digestCountWrap: {backgroundColor: Colors.accentLight, borderRadius: Radius.pill,
    paddingHorizontal: 10, paddingVertical: 2},
  digestCount: {fontSize: FontSize.md, fontWeight: '700', color: Colors.accent},
  digestEmpty: {alignItems: 'center', gap: Spacing.md, marginVertical: 40},
  digestEmptyText: {fontSize: FontSize.sm, color: colors.textMuted, textAlign: 'center'},
  digestError: {fontSize: FontSize.sm, color: Colors.danger, textAlign: 'center', marginVertical: 40},
});
