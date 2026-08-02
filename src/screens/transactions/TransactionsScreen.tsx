import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator, Modal,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionResult, SubmitDispatchRequest} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import TransactionTimelineModal from '../../components/TransactionTimelineModal';
import {parseDescription} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';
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
  const {activeRole} = useAuth();
  const toast = useToast();
  const isBuyer = activeRole === 'Buyer';

  const [txns, setTxns] = useState<TransactionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [dispatchedIds, setDispatchedIds] = useState<Set<string>>(new Set());
  const [timelineTxnId, setTimelineTxnId] = useState<string | null>(null);
  const mountedRef = useRef(true);

  // ── Dispatch modal state ──────────────────────────────────────────
  const [dispatchTxn, setDispatchTxn] = useState<TransactionResult | null>(null);
  const [dispatchType, setDispatchType] = useState('InformalRider');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [pickupStation, setPickupStation] = useState('');
  const [handoffPhotoUrl, setHandoffPhotoUrl] = useState('');
  const [informalAck, setInformalAck] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState('');
  const dispatchTypes = ['InformalRider', 'FormalCourier', 'BusPark'];

  const loadData = useCallback(async () => {
    const role = isBuyer ? 'buyer' : 'seller';
    try {
      const data = await escrowApi.list({role});
      if (mountedRef.current) {
        setTxns(
          (Array.isArray(data) ? data : []).sort((a: any, b: any) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        );
      }
    } catch {
      if (mountedRef.current) setTxns([]);
    }
  }, [isBuyer]);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      await loadData();
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const openDetail = (id: string) => navigation.navigate('TransactionDetail', {id});

  // ── Dispatch handlers ────────────────────────────────────────────
  const openDispatchModal = (txn: TransactionResult) => {
    setDispatchTxn(txn);
    setDispatchType('InformalRider');
    setRiderName('');
    setRiderPhone('');
    setPickupStation('');
    setHandoffPhotoUrl('');
    setInformalAck(false);
    setDispatchError('');
  };

  const closeDispatchModal = () => {
    if (dispatching) return;
    setDispatchTxn(null);
  };

  const isDispatched = (txn: TransactionResult) =>
    txn.displayStatus === 'Dispatched' ||
    txn.status === 'InProgress' ||
    dispatchedIds.has(txn.id);

  const handleSubmitDispatch = async () => {
    if (!dispatchTxn) return;
    if (!riderName.trim() || !riderPhone.trim()) {
      setDispatchError('Rider name and phone are required');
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
        handoffPhotoUrl: handoffPhotoUrl.trim() || undefined,
        informalAcknowledged: informalAck || dispatchType !== 'InformalRider',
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

  const itemOf = (t: TransactionResult) => {
    const p = parseDescription(t.description);
    return p.text || shortId(t.id);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
        tintColor={Colors.accent} />}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Icons.Transactions size={24} color={Colors.dark.text} />
          <Text style={styles.title}>{isBuyer ? 'Purchases' : 'Sales'}</Text>
        </View>
        {!isBuyer && (
          <TouchableOpacity style={styles.newBtn}
            onPress={() => navigation.navigate('More', {screen: 'PaymentLinks'})}>
            <Icons.PlusCircle size={16} color="#000" />
            <Text style={styles.newBtnText}> New</Text>
          </TouchableOpacity>
        )}
      </View>

      <Text style={styles.subtitle}>
        {isBuyer
          ? 'Transactions you have accepted'
          : 'Transactions you initiated and the buyer accepted'}
      </Text>

      {isBuyer && (
        <Text style={styles.buyerHint}>
          Escrow creation is available to sellers only. Accept a seller's payment link to start a protected transaction.
        </Text>
      )}

      <View style={styles.searchBar}>
        <Icons.Search size={16} color={Colors.dark.textMuted} />
        <TextInput style={styles.searchInput} value={search} onChangeText={setSearch}
          placeholder={isBuyer ? 'Search items or sellers...' : 'Search by reference or item...'}
          placeholderTextColor={Colors.dark.textMuted} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {TABS.map(tab => (
          <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)} hitSlop={{top: 2, bottom: 2, left: 4, right: 4}}>
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab === 'InProgress' ? 'In Progress' : tab}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <EmptyState icon="" title={isBuyer ? 'No purchases yet' : 'No sales yet'}
          message={isBuyer
            ? 'Accept a seller payment link to see your purchases here.'
            : 'When a buyer accepts your payment link, the transaction appears here.'} />
      ) : isBuyer ? (
        // ── Buyer view: item | seller | date | status | amount ─────
        filtered.map(txn => (
          <View key={txn.id} style={styles.buyerCard}>
            <TouchableOpacity onPress={() => openDetail(txn.id)} activeOpacity={0.8}>
              <View style={styles.buyerRow}>
                <View style={styles.buyerMain}>
                  <Text style={styles.buyerItem} numberOfLines={1}>{itemOf(txn)}</Text>
                  <View style={styles.buyerMetaRow}>
                    <Icons.Users size={11} color={Colors.dark.textMuted} />
                    <Text style={styles.buyerSeller} numberOfLines={1}>
                      {txn.sellerName || shortId(txn.sellerId)}
                    </Text>
                    <Text style={styles.buyerDate}> · {fmtDate(txn.createdAt)}</Text>
                  </View>
                </View>
                <View style={styles.buyerRight}>
                  <StatusBadge status={txn.displayStatus || txn.status} size="sm" />
                  <Text style={styles.buyerAmount}>{fmtMoney(txn.amount, txn.currency)}</Text>
                </View>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.timelineQuickBtn} onPress={() => setTimelineTxnId(txn.id)}>
              <Icons.Clock size={12} color={Colors.accent} />
              <Text style={styles.timelineQuickText}>Status & Timeline</Text>
            </TouchableOpacity>
          </View>
        ))
      ) : (
        // ── Seller view: reference | item | amount | status | rider | buyer | created | completed ──
        filtered.map(txn => {
          const dispatched = isDispatched(txn);
          const canDispatch = txn.status === 'Funded' && !dispatched;
          return (
            <View key={txn.id} style={styles.sellerCard}>
              <View style={styles.sellerHead}>
                <Text style={styles.sellerRef} numberOfLines={1}>{txn.reference || shortId(txn.id)}</Text>
                <StatusBadge status={txn.displayStatus || txn.status} size="sm" />
              </View>

              <Text style={styles.sellerItem} numberOfLines={2}>{itemOf(txn)}</Text>
              <Text style={styles.sellerAmount}>{fmtMoney(txn.amount, txn.currency)}</Text>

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
                <TouchableOpacity style={styles.viewBtn} onPress={() => openDetail(txn.id)} activeOpacity={0.85}>
                  <Icons.Eye size={14} color={Colors.accent} />
                  <Text style={styles.viewBtnText}> View</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.timelineBtn} onPress={() => setTimelineTxnId(txn.id)} activeOpacity={0.85}>
                  <Icons.Clock size={14} color={Colors.accent} />
                  <Text style={styles.timelineBtnText}> Timeline</Text>
                </TouchableOpacity>

                {canDispatch ? (
                  <TouchableOpacity style={styles.dispatchBtn} onPress={() => openDispatchModal(txn)} activeOpacity={0.85}>
                    <Icons.Send size={14} color="#000" />
                    <Text style={styles.dispatchBtnText}> Dispatch</Text>
                  </TouchableOpacity>
                ) : dispatched ? (
                  <View style={[styles.dispatchBtn, styles.dispatchedBtn]}>
                    <Icons.CheckCircle size={14} color={Colors.dark.textMuted} />
                    <Text style={styles.dispatchedBtnText}> Dispatched</Text>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })
      )}

      {/* ── Status + timeline modal (both parties) ────────────────── */}
      <TransactionTimelineModal
        visible={!!timelineTxnId}
        transactionId={timelineTxnId || ''}
        onClose={() => setTimelineTxnId(null)}
      />

      {/* ── Dispatch Modal (seller completes the dispatch form) ───── */}
      <Modal visible={!!dispatchTxn} transparent animationType="slide"
        onRequestClose={closeDispatchModal}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1}
            onPress={closeDispatchModal} disabled={dispatching} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Dispatch Details</Text>
              <TouchableOpacity onPress={closeDispatchModal} hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
                <Icons.X size={20} color={Colors.dark.textMuted} />
              </TouchableOpacity>
            </View>

            {dispatchTxn && (
              <Text style={styles.modalItem} numberOfLines={1}>
                {itemOf(dispatchTxn)} · {fmtMoney(dispatchTxn.amount, dispatchTxn.currency)}
              </Text>
            )}

            <View style={styles.dispatchTypeRow}>
              {dispatchTypes.map(dt => (
                <TouchableOpacity key={dt}
                  style={[styles.dispatchTypeBtn, dispatchType === dt && styles.dispatchTypeActive]}
                  onPress={() => setDispatchType(dt)}>
                  <Text style={[styles.dispatchTypeText, dispatchType === dt && styles.dispatchTypeTextActive]}>
                    {dt === 'InformalRider' ? 'Rider' : dt === 'FormalCourier' ? 'Courier' : 'Bus Park'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput style={styles.input} value={riderName} onChangeText={setRiderName}
              placeholder="Rider / Bus name *" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={riderPhone} onChangeText={setRiderPhone}
              placeholder="Rider phone *" keyboardType="phone-pad" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={pickupStation} onChangeText={setPickupStation}
              placeholder="Pickup station (optional)" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={handoffPhotoUrl} onChangeText={setHandoffPhotoUrl}
              placeholder="Handoff photo URL (optional)" placeholderTextColor={Colors.dark.textMuted} />

            {dispatchType === 'InformalRider' && (
              <TouchableOpacity style={styles.ackRow} onPress={() => setInformalAck(!informalAck)}>
                <View style={[styles.ackCheckbox, informalAck && styles.ackCheckboxActive]}>
                  {informalAck ? <Text style={styles.ackCheckmark}>✓</Text> : null}
                </View>
                <Text style={styles.ackLabel}>
                  I confirm this is an informal rider (no formal tracking)
                </Text>
              </TouchableOpacity>
            )}

            {dispatchError ? (
              <View style={styles.errorBox}><Text style={styles.errorText}>{dispatchError}</Text></View>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={closeDispatchModal}
                disabled={dispatching}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSubmitDispatch}
                disabled={dispatching || !riderName.trim() || !riderPhone.trim()}>
                {dispatching
                  ? <ActivityIndicator color="#000" size="small" />
                  : <Text style={styles.submitText}>Submit Dispatch</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xs},
  headerTitleRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text},
  subtitle: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginBottom: Spacing.md},
  buyerHint: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    backgroundColor: Colors.warningLight,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    lineHeight: 16,
  },
  newBtn: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md, minHeight: 48},
  newBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.sm},
  searchBar: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.dark.bgSecondary,
    borderWidth: 1.5, borderColor: Colors.dark.border, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, marginBottom: Spacing.md},
  searchInput: {flex: 1, paddingVertical: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md, marginLeft: Spacing.sm},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, minHeight: 44, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: Colors.dark.border, marginRight: Spacing.sm},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.dark.textSecondary},
  tabTextActive: {color: Colors.dark.textInverse},

  // Buyer card
  buyerCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  buyerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md},
  buyerMain: {flex: 1},
  buyerItem: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  buyerMetaRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 3},
  buyerSeller: {fontSize: FontSize.xs, color: Colors.dark.textSecondary, flexShrink: 1},
  buyerDate: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  buyerRight: {alignItems: 'flex-end', gap: 6},
  buyerAmount: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},

  // Seller card
  sellerCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  sellerHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm, gap: Spacing.sm},
  sellerRef: {fontSize: FontSize.xs, color: Colors.dark.textMuted, flexShrink: 1},
  sellerItem: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  sellerAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.dark.text, marginVertical: Spacing.xs},
  sellerGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.xs},
  sellerCell: {width: '46%'},
  sellerLabel: {fontSize: 10, color: Colors.dark.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  sellerValue: {fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500', marginTop: 2},
  sellerActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  viewBtn: {flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: Radius.lg, borderWidth: 1.5, borderColor: Colors.accent,
    backgroundColor: Colors.accentLight, padding: Spacing.md, minHeight: 48},
  viewBtnText: {color: Colors.accent, fontWeight: '700', fontSize: FontSize.md},
  timelineBtn: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.dark.border,
    backgroundColor: Colors.dark.bgSecondary, paddingHorizontal: Spacing.md, minHeight: 48},
  timelineBtnText: {color: Colors.accent, fontWeight: '600', fontSize: FontSize.sm},
  timelineQuickBtn: {flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: Spacing.sm, paddingVertical: 8, minHeight: 48},
  timelineQuickText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '600'},
  dispatchBtn: {flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, minHeight: 48},
  dispatchBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  dispatchedBtn: {backgroundColor: Colors.dark.bgSecondary, borderWidth: 1.5, borderColor: Colors.dark.border, opacity: 0.6},
  dispatchedBtnText: {color: Colors.dark.textMuted, fontWeight: '700', fontSize: FontSize.md},

  // Dispatch modal
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalBackdrop: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0},
  modalContent: {backgroundColor: Colors.dark.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: Colors.dark.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  modalItem: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginBottom: Spacing.lg},
  dispatchTypeRow: {flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md},
  dispatchTypeBtn: {flex: 1, paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: Colors.dark.border, backgroundColor: Colors.dark.bgSecondary},
  dispatchTypeActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  dispatchTypeText: {fontSize: FontSize.xs, fontWeight: '600', color: Colors.dark.textSecondary},
  dispatchTypeTextActive: {color: Colors.accent},
  input: {backgroundColor: Colors.dark.bgSecondary, borderWidth: 1.5, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md, marginBottom: Spacing.md},
  ackRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, minHeight: 48, marginBottom: Spacing.sm},
  ackCheckbox: {width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: Colors.dark.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.dark.bgSecondary},
  ackCheckboxActive: {borderColor: Colors.accent, backgroundColor: Colors.accent},
  ackCheckmark: {fontSize: 12, color: '#000', fontWeight: '700'},
  ackLabel: {flex: 1, fontSize: FontSize.xs, color: Colors.dark.textSecondary, lineHeight: 16},
  errorBox: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md},
  errorText: {color: Colors.danger, fontSize: FontSize.sm},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm},
  cancelBtn: {flex: 1, backgroundColor: Colors.dark.bgSecondary, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center', minHeight: 48},
  cancelText: {color: Colors.dark.textSecondary, fontWeight: '600'},
  submitBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center', minHeight: 48},
  submitText: {color: '#000', fontWeight: '700'},
});
