import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator, Modal, FlatList,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionResult, SubmitDispatchRequest} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, TouchSlop, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import TransactionTimelineModal from '../../components/TransactionTimelineModal';
import {useSnapStrip} from '../../hooks/useSnapStrip';
import {parseDescription, sameUser, isRefundedTxn, sellerPayout} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';
import {useSignalR} from '../../context/SignalRContext';
import {useToast} from '../../context/ToastContext';

const TABS = ['All', 'Created', 'Pending', 'Funded', 'InProgress', 'Delivered', 'Released', 'Cancelled'];

function fmtMoney(amount: number, currency = 'NGN') {
  return `${(amount || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})} ${currency}`;
}
function fmtDate(d?: string) {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});
}
function shortId(id?: string) { return id ? `${id.substring(0, 8)}...` : '-'; }

export default function TransactionsScreen({navigation}: any) {
  const {activeRole, user} = useAuth();
  const {subscribeTransactionUpdates} = useSignalR();
  const toast = useToast();
  const isBuyer = activeRole === 'Buyer';
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [txns, setTxns] = useState<TransactionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [dispatchedIds, setDispatchedIds] = useState<Set<string>>(new Set());
  const [timelineTxnId, setTimelineTxnId] = useState<string | null>(null);
  const mountedRef = useRef(true);

  // ── Dispatch modal state ──────────────────────────────────────────
  // Scroll-snap for the status filter tab strip
  const tabsSnap = useSnapStrip(0);

  const [dispatchTxn, setDispatchTxn] = useState<TransactionResult | null>(null);
  const [dispatchType, setDispatchType] = useState('InformalRider');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [pickupStation, setPickupStation] = useState('');
  const [pickupStationAddress, setPickupStationAddress] = useState('');
  const [courierName, setCourierName] = useState('');
  const [courierTrackingCode, setCourierTrackingCode] = useState('');
  const [handoffPhotoUrl, setHandoffPhotoUrl] = useState('');
  const [informalAck, setInformalAck] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState('');
  // The seller's own half of the 12-digit split, fetched when the form opens (DEC-5) so the
  // 6 digits can go on a slip and into the handoff photo. Null until that call succeeds.
  const [dispatchCode, setDispatchCode] = useState<{sellerPin: string; reissued: boolean; message: string} | null>(null);
  const dispatchTypes = ['InformalRider', 'FormalCourier', 'BusPark'];
  // High-value threshold (matches DeliveryService.HighValueThreshold = ₦500k):
  // amounts at or above it REQUIRE a formal courier with tracking.
  const isHighValue = (dispatchTxn?.amount || 0) >= 500000;
  // A handoff photo is required for every dispatch type, including formal courier: a courier
  // tracking number proves a parcel moved between hubs, not that this buyer got this item.
  // Informal riders and bus-park drop-offs have no tracking — the seller must see a
  // warning and consent before the Submit Dispatch button becomes active.
  const isInformalOrBus = dispatchType === 'InformalRider' || dispatchType === 'BusPark';

  const loadData = useCallback(async () => {
    try {
      // The web transaction view returns both sides of the user's account. Do the
      // same here; the row renderer below derives buyer/seller actions per record.
      const data = await escrowApi.list();
      if (mountedRef.current) {
        setTxns(
          (Array.isArray(data) ? data : []).sort((a: any, b: any) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        );
      }
    } catch {
      if (mountedRef.current) setTxns([]);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      await loadData();
      if (mountedRef.current) setLoading(false);
    })();
    // Re-load whenever the list regains focus (returning from the detail screen):
    // a dispatch/delivery/refund performed on the detail screen must be reflected
    // here without a manual pull-to-refresh. Optional-chained so screens rendered
    // without a real navigator (unit tests) degrade to mount-only loading.
    const unsub = navigation?.addListener?.('focus', () => { loadData(); });
    // Live-refresh on SignalR transaction updates (e.g. a counterparty opens a
    // dispute — the row must flip to Disputed without pull-to-refresh).
    const unsubUpdates = subscribeTransactionUpdates(() => { loadData(); });
    return () => { mountedRef.current = false; unsub?.(); unsubUpdates?.(); };
  }, [loadData, navigation, subscribeTransactionUpdates]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const openDetail = (id: string) => navigation.navigate('TransactionDetail', {id});

  // ── Dispatch handlers ────────────────────────────────────────────
  /**
   * Opens the dispatch form, minting the split code server-side first (DEC-5).
   *
   * The code must exist before the photo is taken, otherwise it cannot be written on the slip
   * the photo is required to show. Reopening within the TTL returns the same code so a photo
   * already taken stays valid.
   */
  const openDispatchModal = async (txn: TransactionResult) => {
    setDispatchTxn(txn);
    // High-value escrows must use a formal courier — default to it when applicable.
    setDispatchType((txn.amount || 0) >= 500000 ? 'FormalCourier' : 'InformalRider');
    setRiderName('');
    setRiderPhone('');
    setPickupStation('');
    setPickupStationAddress('');
    setCourierName('');
    setCourierTrackingCode('');
    setHandoffPhotoUrl('');
    setInformalAck(false);
    setDispatchError('');

    setDispatching(true);
    try {
      const opened = await escrowApi.openDispatchForm(txn.id);
      setDispatchCode(opened);
    } catch (e: any) {
      setDispatchCode(null);
      setDispatchError(e?.response?.data?.error || e?.message || 'Could not open the dispatch form');
    } finally {
      setDispatching(false);
    }
  };

  const changeDispatchType = (dt: string) => {
    // High-value escrows (₦500k+) cannot switch off formal courier.
    if (isHighValue && dt !== 'FormalCourier') return;
    setDispatchType(dt);
    setInformalAck(false); // consent is per-method; re-request on switch
  };

  const closeDispatchModal = () => {
    if (dispatching) return;
    setDispatchTxn(null);
  };

  const isDispatched = (txn: TransactionResult) =>
    txn.displayStatus === 'Dispatched' ||
    txn.status === 'InProgress' ||
    dispatchedIds.has(txn.id);

  // Refunded transactions are terminal and archived: they keep NO action buttons,
  // and the row's "View" affordance is replaced by a disabled "Refunded" tag (the
  // refund status is visible on the badge; the detail screen is no longer reachable).
  // displayStatus covers the internal payout states (PayoutInitiated/Settled/Failed)
  // whose headline still reads "Refunded" — see the shared isRefundedTxn util.
  const handleSubmitDispatch = async () => {
    if (!dispatchTxn) return;
    if (!riderName.trim() || !riderPhone.trim()) {
      setDispatchError('Rider name and phone are required');
      return;
    }
    if (isHighValue && dispatchType !== 'FormalCourier') {
      setDispatchError('High-value transactions (₦500,000+) require a formal courier with a tracking code');
      return;
    }
    if (dispatchType === 'FormalCourier' && !courierTrackingCode.trim()) {
      setDispatchError('Tracking code is required for formal courier dispatch');
      return;
    }
    if (!handoffPhotoUrl.trim()) {
      setDispatchError('Handoff photo is required for every dispatch type');
      return;
    }
    if (isInformalOrBus && !informalAck) {
      setDispatchError('Please read and confirm the informal dispatch warning before submitting.');
      return;
    }
    setDispatching(true);
    setDispatchError('');
    try {
      const req: SubmitDispatchRequest = {
        dispatchType,
        riderOrBusName: riderName.trim(),
        riderOrBusPhone: riderPhone.trim(),
        pickupStationName: pickupStation.trim() || undefined,
        pickupStationAddress: pickupStationAddress.trim() || undefined,
        formalCourierName: courierName.trim() || undefined,
        formalCourierTrackingCode: courierTrackingCode.trim() || undefined,
        handoffPhotoUrl: handoffPhotoUrl.trim() || undefined,
        informalAcknowledged: informalAck || !isInformalOrBus,
      };
      await escrowApi.submitDispatch(dispatchTxn.id, req);
      toast.show('Item dispatched!', 'success');
      setDispatchedIds(prev => new Set(prev).add(dispatchTxn.id));
      setDispatchTxn(null);
      await loadData();
    } catch (e: any) {
      setDispatchError(e?.response?.data?.error || e?.message || 'Dispatch failed');
    }
    setDispatching(false);
  };

  const filtered = txns.filter(t => {
    if (activeTab !== 'All') {
      const matches =
        t.status === activeTab ||
        (activeTab === 'Pending' && t.status === 'AwaitingFunding') ||
        (activeTab === 'Created' && t.status === 'Created');
      if (!matches) return false;
    }
    if (search) {
      const q = search.toLowerCase();
      const dp = parseDescription(t.description);
      return (
        t.reference?.toLowerCase().includes(q) ||
        dp.text.toLowerCase().includes(q) ||
        t.buyerName?.toLowerCase().includes(q) ||
        t.sellerName?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (loading) return <SkeletonLoader />;

  // Keep only rows belonging to this account. Never infer "seller" merely because
  // the buyer comparison failed while profile hydration is still in flight.
  const visibleTxns = filtered.filter(t =>
    sameUser(t.buyerId, user?.userId) || sameUser(t.sellerId, user?.userId),
  );

  // Item name only — strips the [Category] prefix and the " — " detailed description.
  const itemOf = (t: TransactionResult) => {
    const p = parseDescription(t.description);
    return p.name || shortId(t.id);
  };

  // One FlatList cell per transaction. A dual-role account can have buyer and
  // seller transactions at the same time — the row renders from the role the
  // current user plays in THAT transaction.
  const renderRow = (txn: TransactionResult) => {
    const isBuyerOfTxn = sameUser(txn.buyerId, user?.userId);
    const refunded = isRefundedTxn(txn);
    const dispatched = isDispatched(txn);
    const isSellerOfTxn = sameUser(txn.sellerId, user?.userId);
    const canDispatch = txn.status === 'Funded' && !dispatched && isSellerOfTxn;
    return isBuyerOfTxn ? (
      <View style={styles.buyerCard}>
        <TouchableOpacity onPress={refunded ? undefined : () => openDetail(txn.id)}
          activeOpacity={0.8} disabled={refunded}
          accessibilityRole="button"
          accessibilityLabel={refunded ? 'Refunded transaction, no further action' : `View transaction ${itemOf(txn)}`}
          accessibilityState={{disabled: refunded}}>
          <View style={styles.buyerRow}>
            <View style={styles.buyerMain}>
              <Text style={styles.buyerItem} numberOfLines={1}>{itemOf(txn)}</Text>
              <View style={styles.buyerMetaRow}>
                <Icons.Users size={11} color={colors.textMuted} />
                <Text style={styles.buyerSeller} numberOfLines={1}>
                  {txn.sellerName || shortId(txn.sellerId)}
                </Text>
                <Text style={styles.buyerDate}> · {fmtDate(txn.createdAt)}</Text>
              </View>
            </View>
            <View style={styles.buyerRight}>
              <StatusBadge status={txn.displayStatus || txn.status} size="sm" />
              <Text style={styles.buyerAmount}>{fmtMoney(isBuyerOfTxn ? txn.amount : sellerPayout(txn), txn.currency)}</Text>
            </View>
          </View>
        </TouchableOpacity>
        {refunded ? (
          <View style={[styles.refundedTag, styles.refundedTagInline]}>
            <Text style={styles.refundedTagText}>Refunded — no further action</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.timelineQuickBtn} hitSlop={TouchSlop.compact}
            onPress={() => setTimelineTxnId(txn.id)}
            accessibilityRole="button" accessibilityLabel={`View status and timeline for ${itemOf(txn)}`}>
            <Icons.Clock size={12} color={Colors.accent} />
            <Text style={styles.timelineQuickText}>Status & Timeline</Text>
          </TouchableOpacity>
        )}
      </View>
    ) : (
      /* ── Seller row: reference | item | amount | status | rider | buyer | created | completed ── */
      <View style={styles.sellerCard}>
        <View style={styles.sellerHead}>
          <Text style={styles.sellerRef} numberOfLines={1}>{txn.reference || shortId(txn.id)}</Text>
          <StatusBadge status={txn.displayStatus || txn.status} size="sm" />
        </View>

        <Text style={styles.sellerItem} numberOfLines={2}>{itemOf(txn)}</Text>
        <Text style={styles.sellerAmount}>{fmtMoney(sellerPayout(txn), txn.currency)}</Text>

        <View style={styles.sellerGrid}>
          <View style={styles.sellerCell}>
            <Text style={styles.sellerLabel}>Rider</Text>
            <Text style={styles.sellerValue} numberOfLines={1}>
              {txn.riderName ? txn.riderName + (txn.riderPhone ? ` (${txn.riderPhone})` : '') : '-'}
            </Text>
          </View>
          <View style={styles.sellerCell}>
            <Text style={styles.sellerLabel}>Buyer</Text>
            <Text style={styles.sellerValue} numberOfLines={1}>
              {txn.buyerName || shortId(txn.buyerId)}
            </Text>
          </View>
          <View style={styles.sellerCell}>
            <Text style={styles.sellerLabel}>Created</Text>
            <Text style={styles.sellerValue}>{fmtDate(txn.createdAt)}</Text>
          </View>
          <View style={styles.sellerCell}>
            <Text style={styles.sellerLabel}>Completed</Text>
            <Text style={styles.sellerValue}>
              {txn.status === 'Released' || txn.status === 'Completed'
                ? fmtDate(txn.releasedAt)
                : '-'}
            </Text>
          </View>
        </View>

        <View style={styles.sellerActions}>
          {refunded ? (
            // Refunded = archived: single disabled "Refunded" tag, no actions.
            <View style={[styles.refundedBtn, styles.Flex]}>
              <Icons.CheckCircle size={14} color={colors.textMuted} />
              <Text style={styles.refundedBtnText}> Refunded</Text>
            </View>
          ) : (
            <>
              <TouchableOpacity style={styles.viewBtn} onPress={() => openDetail(txn.id)} activeOpacity={0.85}
              accessibilityRole="button" accessibilityLabel={`View transaction ${itemOf(txn)}`}>
                <Icons.Eye size={14} color={Colors.accent} />
                <Text style={styles.viewBtnText}> View</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.timelineBtn} onPress={() => setTimelineTxnId(txn.id)} activeOpacity={0.85}
                accessibilityRole="button" accessibilityLabel={`View status and timeline for ${itemOf(txn)}`}>
                <Icons.Clock size={14} color={Colors.accent} />
                <Text style={styles.timelineBtnText}> Timeline</Text>
              </TouchableOpacity>

              {canDispatch ? (
                <TouchableOpacity style={styles.dispatchBtn} onPress={() => openDispatchModal(txn)} activeOpacity={0.85}
                  accessibilityRole="button" accessibilityLabel={`Dispatch ${itemOf(txn)}`}>
                  <Icons.Send size={14} color={colors.onAccent} />
                  <Text style={styles.dispatchBtnText}> Dispatch</Text>
                </TouchableOpacity>
              ) : dispatched ? (
                <View style={[styles.dispatchBtn, styles.dispatchedBtn]}>
                  <Icons.CheckCircle size={14} color={colors.textMuted} />
                  <Text style={styles.dispatchedBtnText}> Dispatched</Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={visibleTxns}
        keyExtractor={(t: TransactionResult) => t.id}
        initialNumToRender={12}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
          tintColor={Colors.accent} />}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <Icons.Transactions size={24} color={colors.text} />
                <Text style={styles.title}>Transactions</Text>
              </View>
              {!isBuyer && (
                <TouchableOpacity style={styles.newBtn}
                  onPress={() => navigation.navigate('More', {screen: 'PaymentLinks'})}>
                  <Icons.PlusCircle size={16} color={colors.onAccent} />
                  <Text style={styles.newBtnText}> New</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.subtitle}>All your purchases and sales</Text>

            <View style={styles.searchBar}>
              <Icons.Search size={16} color={colors.textMuted} />
              <TextInput style={styles.searchInput} value={search} onChangeText={setSearch}
                placeholder="Search by reference, item, or counterparty..."
                placeholderTextColor={colors.textMuted}
                accessibilityLabel="Search transactions" />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}
              onLayout={e => tabsSnap.setViewport(e.nativeEvent.layout.width)}
              {...tabsSnap.snapProps}
              contentContainerStyle={{paddingRight: tabsSnap.contentPad}}>
              {TABS.map(tab => (
                <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]}
                  onPress={() => setActiveTab(tab)} hitSlop={TouchSlop.compact}
                  onLayout={e => tabsSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
                  accessibilityRole="button" accessibilityState={{selected: activeTab === tab}}
                  accessibilityLabel={`Filter transactions: ${tab === 'InProgress' ? 'In Progress' : tab}`}>
                  <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                    {tab === 'InProgress' ? 'In Progress' : tab}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        }
        ListEmptyComponent={
          <EmptyState icon="" title="No transactions yet"
            message="Your purchases and sales will appear here." />
        }
        renderItem={({item}) => renderRow(item)}
      />

      {/* ── Status + timeline modal (both parties) ────────────────── */}
      <TransactionTimelineModal
        visible={!!timelineTxnId}
        transactionId={timelineTxnId || ''}
        onClose={() => setTimelineTxnId(null)}
      />

      {/* ── Dispatch Modal (seller completes the dispatch form) ───── */}
      <Modal visible={!!dispatchTxn} transparent animationType="slide"
        onRequestClose={closeDispatchModal} accessibilityViewIsModal>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1}
            onPress={closeDispatchModal} disabled={dispatching} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Dispatch Details</Text>
              <TouchableOpacity onPress={closeDispatchModal} hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
                <Icons.X size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {dispatchTxn && (
              <Text style={styles.modalItem} numberOfLines={1}>
                {itemOf(dispatchTxn)} · {fmtMoney(sellerPayout(dispatchTxn), dispatchTxn.currency)}
              </Text>
            )}

            {/* The seller's own 6 digits, shown before the photo is taken so the slip can
                carry them. Wording here is identical to the web copy on purpose. */}
            {dispatchCode && (
              <View style={styles.dispatchCodeBox}>
                <Text style={styles.dispatchCodeLabel}>YOUR 6-DIGIT HANDOFF CODE</Text>
                <Text style={styles.dispatchCodeValue}>{dispatchCode.sellerPin}</Text>
                {dispatchCode.reissued && (
                  <Text style={styles.dispatchCodeWarn}>{dispatchCode.message}</Text>
                )}
                <Text style={styles.dispatchCodeHelp}>
                  Write the 6 digits shown above on a slip and include it in the photo. Give this
                  6-digit code to your rider only when you hand them the package in person. Never
                  read it out over a phone call beforehand.
                </Text>
              </View>
            )}

            <View style={styles.dispatchTypeRow}>
              {dispatchTypes.map(dt => (
                <TouchableOpacity key={dt}
                  style={[styles.dispatchTypeBtn, dispatchType === dt && styles.dispatchTypeActive]}
                  onPress={() => changeDispatchType(dt)}
                  accessibilityRole="button" accessibilityState={{selected: dispatchType === dt}}
                  accessibilityLabel={dt === 'InformalRider' ? 'Dispatch via rider' : dt === 'FormalCourier' ? 'Dispatch via courier' : 'Dispatch via bus park'}>
                  <Text style={[styles.dispatchTypeText, dispatchType === dt && styles.dispatchTypeTextActive]}>
                    {dt === 'InformalRider' ? 'Rider' : dt === 'FormalCourier' ? 'Courier' : 'Bus Park'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput style={styles.input} value={riderName} onChangeText={setRiderName}
              placeholder="Rider / Bus name *" placeholderTextColor={colors.textMuted} />
            <TextInput style={styles.input} value={riderPhone} onChangeText={setRiderPhone}
              placeholder="Rider phone *" keyboardType="phone-pad" placeholderTextColor={colors.textMuted} />
            {dispatchType === 'BusPark' && (
              <>
                <TextInput style={styles.input} value={pickupStation} onChangeText={setPickupStation}
                  placeholder="Pickup station name" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={pickupStationAddress} onChangeText={setPickupStationAddress}
                  placeholder="Pickup station address" placeholderTextColor={colors.textMuted} />
              </>
            )}
            {dispatchType === 'FormalCourier' && (
              <>
                <TextInput style={styles.input} value={courierName} onChangeText={setCourierName}
                  placeholder="Courier name (e.g. GIG, DHL)" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={courierTrackingCode} onChangeText={setCourierTrackingCode}
                  placeholder="Tracking code *" placeholderTextColor={colors.textMuted} />
              </>
            )}
            {dispatchType !== 'BusPark' && dispatchType !== 'FormalCourier' && (
              <TextInput style={styles.input} value={pickupStation} onChangeText={setPickupStation}
                placeholder="Pickup station (optional)" placeholderTextColor={colors.textMuted} />
            )}
            <TextInput style={styles.input} value={handoffPhotoUrl} onChangeText={setHandoffPhotoUrl}
              placeholder="Handoff photo URL *"
              placeholderTextColor={colors.textMuted} />

            {isHighValue && dispatchType !== 'FormalCourier' && (
              <View style={styles.informalWarning}>
                <Text style={styles.informalWarningTitle}>⚠ High-value escrow</Text>
                <Text style={styles.informalWarningText}>
                  ₦500,000+ escrows must use a formal courier with a tracking code.
                </Text>
              </View>
            )}

            {isInformalOrBus && (
              <>
                <View style={styles.informalWarning}>
                  <Text style={styles.informalWarningTitle}>
                    ⚠ {dispatchType === 'BusPark' ? 'Bus-park drop-off' : 'Informal rider'} — no formal tracking
                  </Text>
                  <Text style={styles.informalWarningText}>
                    There is no courier tracking for this dispatch method. You accept the risk that
                    delivery status is only verifiable through the buyer's confirmation, and PayGuard
                    may not be able to trace the item if it goes missing.
                  </Text>
                </View>
                <TouchableOpacity style={styles.ackRow} onPress={() => setInformalAck(!informalAck)}
                  accessibilityRole="checkbox" accessibilityState={{checked: informalAck}}
                  accessibilityLabel="Accept dispatch risk without formal tracking">
                  <View style={[styles.ackCheckbox, informalAck && styles.ackCheckboxActive]}>
                    {informalAck ? <Text style={styles.ackCheckmark}>✓</Text> : null}
                  </View>
                  <Text style={styles.ackLabel}>
                    I understand and accept the risk of dispatching without formal tracking
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {dispatchError ? (
              <View style={styles.errorBox}><Text style={styles.errorText}>{dispatchError}</Text></View>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={closeDispatchModal}
                disabled={dispatching}
                accessibilityRole="button" accessibilityLabel="Cancel dispatch"
                accessibilityState={{disabled: dispatching}}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSubmitDispatch}
                disabled={dispatching || !riderName.trim() || !riderPhone.trim() || (isInformalOrBus && !informalAck)}
                accessibilityRole="button" accessibilityLabel="Submit dispatch"
                accessibilityState={{disabled: dispatching || !riderName.trim() || !riderPhone.trim() || (isInformalOrBus && !informalAck), busy: dispatching}}>
                {dispatching
                  ? <ActivityIndicator color={colors.onAccent} size="small" />
                  : <Text style={styles.submitText}>Submit Dispatch</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  refundedTagInline: {alignSelf: 'flex-end', marginTop: Spacing.sm},
  Flex: { flex: 1 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xs},
  headerTitleRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.xs, color: colors.textMuted, marginBottom: Spacing.md},
  buyerHint: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    backgroundColor: Colors.warningLight,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    lineHeight: 16,
  },
  newBtn: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md, minHeight: 48,
    justifyContent: 'center',},
  newBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.sm,
    textAlign: 'center',},
  searchBar: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSecondary,
    borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, marginBottom: Spacing.md},
  searchInput: {flex: 1, paddingVertical: Spacing.md, color: colors.text, fontSize: FontSize.md, marginLeft: Spacing.sm},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, minHeight: 32, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: colors.border, marginRight: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: colors.textSecondary,
    textAlign: 'center',},
  tabTextActive: {color: colors.textInverse},

  // Buyer card
  buyerCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  buyerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md},
  buyerMain: {flex: 1},
  buyerItem: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  buyerMetaRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 3},
  buyerSeller: {fontSize: FontSize.xs, color: colors.textSecondary, flexShrink: 1},
  buyerDate: {fontSize: FontSize.xs, color: colors.textMuted},
  buyerRight: {alignItems: 'flex-end', gap: 6},
  buyerAmount: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},

  // Seller card
  sellerCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  sellerHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm, gap: Spacing.sm},
  sellerRef: {fontSize: FontSize.xs, color: colors.textMuted, flexShrink: 1},
  sellerItem: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  sellerAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, marginVertical: Spacing.xs},
  sellerGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.xs},
  sellerCell: {width: '46%'},
  sellerLabel: {fontSize: FontSize.xs2, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  sellerValue: {fontSize: FontSize.sm, color: colors.text, fontWeight: '500', marginTop: 2},
  sellerActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  viewBtn: {flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: Radius.lg, borderWidth: 1.5, borderColor: Colors.accent,
    backgroundColor: Colors.accentLight, padding: Spacing.md, minHeight: 48},
  viewBtnText: {color: Colors.accent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  timelineBtn: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.bgSecondary, paddingHorizontal: Spacing.md, minHeight: 48},
  timelineBtnText: {color: Colors.accent, fontWeight: '600', fontSize: FontSize.sm,
    textAlign: 'center',},
  timelineQuickBtn: {flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: Spacing.xs, paddingVertical: 3, minHeight: 28,
    justifyContent: 'center',},
  timelineQuickText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '600',
    textAlign: 'center',},
  dispatchBtn: {flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, minHeight: 48},
  dispatchBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  dispatchedBtn: {backgroundColor: colors.bgSecondary, borderWidth: 1.5, borderColor: colors.border, opacity: 0.6},
  dispatchedBtnText: {color: colors.textMuted, fontWeight: '700', fontSize: FontSize.md},

  // Refunded (archived) tag — replaces the action row for refunded transactions
  refundedBtn: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: Radius.lg, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.bgSecondary, padding: Spacing.md, minHeight: 48, opacity: 0.6},
  refundedBtnText: {color: colors.textMuted, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  refundedTag: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSecondary,
    borderWidth: 1, borderColor: colors.border, borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md, paddingVertical: 4, minHeight: 28, opacity: 0.7,
    justifyContent: 'center',},
  refundedTagText: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '600',
    textAlign: 'center',},

  // Dispatch modal
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalBackdrop: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0},
  modalContent: {backgroundColor: colors.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: colors.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  modalItem: {fontSize: FontSize.xs, color: colors.textMuted, marginBottom: Spacing.lg},
  dispatchTypeRow: {flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md},
  // The seller's own half of the split. Kept visually distinct from the inputs below it:
  // these digits are the thing to copy onto a slip, not something to edit.
  dispatchCodeBox: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    gap: Spacing.xs,
  },
  dispatchCodeLabel: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  dispatchCodeValue: {
    fontSize: FontSize['5xl'],
    fontWeight: '700',
    letterSpacing: 6,
    color: Colors.accent,
    fontFamily: 'monospace',
  },
  dispatchCodeWarn: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    fontWeight: '600',
  },
  dispatchCodeHelp: {
    fontSize: FontSize.sm,
    color: colors.textMuted,
    lineHeight: 18,
    marginTop: Spacing.xs,
  },
  dispatchTypeBtn: {flex: 1, paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.bgSecondary,
    justifyContent: 'center',},
  dispatchTypeActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  dispatchTypeText: {fontSize: FontSize.xs, fontWeight: '600', color: colors.textSecondary,
    textAlign: 'center',},
  dispatchTypeTextActive: {color: Colors.accent},
  input: {backgroundColor: colors.bgSecondary, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md, marginBottom: Spacing.md},
  ackRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, minHeight: 48, marginBottom: Spacing.sm},
  ackCheckbox: {width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSecondary},
  ackCheckboxActive: {borderColor: Colors.accent, backgroundColor: Colors.accent},
  ackCheckmark: {fontSize: FontSize.xs, color: colors.onAccent, fontWeight: '700'},
  ackLabel: {flex: 1, fontSize: FontSize.xs, color: colors.textSecondary, lineHeight: 16},
  informalWarning: {backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: Colors.warning, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  informalWarningTitle: {fontSize: FontSize.xs, color: Colors.warning, fontWeight: '700', marginBottom: 4},
  informalWarningText: {fontSize: FontSize.xs, color: colors.textSecondary, lineHeight: 16},
  errorBox: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md},
  errorText: {color: Colors.danger, fontSize: FontSize.sm},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm},
  cancelBtn: {flex: 1, backgroundColor: colors.bgSecondary, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center', minHeight: 48},
  cancelText: {color: colors.textSecondary, fontWeight: '600',
    textAlign: 'center',},
  submitBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center', minHeight: 48},
  submitText: {color: colors.onAccent, fontWeight: '700',
    textAlign: 'center',},
});
