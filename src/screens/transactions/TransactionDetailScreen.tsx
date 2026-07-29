import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionDetail, TransactionEvent, PaymentReceiptResult, SubmitDispatchRequest} from '../../types';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import DeadlineTimer from '../../components/DeadlineTimer';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {parseDescription} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';

const stageDefs = [
  {key: 'Created', label: 'Created'},
  {key: 'AwaitingFunding', label: 'Awaiting Funding'},
  {key: 'Funded', label: 'Funded'},
  {key: 'InProgress', label: 'Dispatched'},
  {key: 'Delivered', label: 'Delivered'},
  {key: 'Released', label: 'Released'},
];
const statusOrder = ['Created','AwaitingFunding','Funded','InProgress','Delivered','Released'];

function getStageDesc(key: string, isCompleted: boolean, isActive: boolean) {
  if (isActive) {
    const activeTexts: Record<string, string> = {
      'Created': 'Transaction created, awaiting buyer funding',
      'AwaitingFunding': 'Buyer needs to deposit funds into escrow',
      'Funded': 'Funds secured! Seller should dispatch the item',
      'InProgress': 'Item dispatched. Buyer should confirm delivery',
      'Delivered': 'Delivery confirmed! Seller can release funds',
      'Released': 'Transaction complete',
    };
    return activeTexts[key] || '';
  }
  if (isCompleted) {
    const completedTexts: Record<string, string> = {
      'Created': 'Escrow created',
      'AwaitingFunding': 'Funded',
      'Funded': 'Funds secured',
      'InProgress': 'Dispatched',
      'Delivered': 'Confirmed',
      'Released': 'Complete',
    };
    return completedTexts[key] || '';
  }
  return '';
}

export default function TransactionDetailScreen({route, navigation}: any) {
  const {id} = route.params;
  const {user} = useAuth();
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [settlementRef, setSettlementRef] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [receipt, setReceipt] = useState<PaymentReceiptResult | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const mountedRef = useRef(true);

  // ── Dispatch form state ────────────────────────────────────────────
  const [showDispatchForm, setShowDispatchForm] = useState(false);
  const [dispatchType, setDispatchType] = useState('InformalRider');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [pickupStation, setPickupStation] = useState('');
  const [handoffPhotoUrl, setHandoffPhotoUrl] = useState('');
  const [informalAck, setInformalAck] = useState(false);
  const dispatchTypes = ['InformalRider', 'FormalCourier', 'BusPark'];

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const data = await escrowApi.getDetail(id);
        if (mountedRef.current) setDetail(data);

        // Auto-fetch receipt if the transaction is released/completed
        if (data?.status === 'Released' || data?.status === 'Completed') {
          setReceiptLoading(true);
          try {
            const r = await escrowApi.getReceipt(id);
            if (mountedRef.current) setReceipt(r);
          } catch { /* receipt may not exist yet */ }
          if (mountedRef.current) setReceiptLoading(false);
        }
      } catch {}
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, [id]);

  const isSeller = detail?.sellerId === user?.userId;

  const handleAction = async (action: () => Promise<void>, msg: string) => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await action();
      setSuccess(msg);
      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);

      // Fetch receipt after release
      if (d?.status === 'Released' || d?.status === 'Completed') {
        setReceiptLoading(true);
        try {
          const r = await escrowApi.getReceipt(id);
          if (mountedRef.current) setReceipt(r);
        } catch { /* ok */ }
        if (mountedRef.current) setReceiptLoading(false);
      }
    }
    catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Action failed'); }
    setBusy(false);
  };

  const handleSubmitDispatch = async () => {
    if (!riderName.trim() || !riderPhone.trim()) {
      setError('Rider name and phone are required');
      return;
    }

    setBusy(true); setError(''); setSuccess('');
    try {
      const req: SubmitDispatchRequest = {
        dispatchType,
        riderOrBusName: riderName.trim(),
        riderOrBusPhone: riderPhone.trim(),
        pickupStationName: pickupStation.trim() || undefined,
        handoffPhotoUrl: handoffPhotoUrl.trim() || undefined,
        informalAcknowledged: informalAck || dispatchType !== 'InformalRider',
      };

      const result = await escrowApi.submitDispatch(id, req);
      setSuccess('Delivery dispatched successfully!');
      setShowDispatchForm(false);
      setRiderName(''); setRiderPhone(''); setPickupStation(''); setHandoffPhotoUrl(''); setInformalAck(false);

      // Refresh the detail view
      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);
    }
    catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Dispatch failed'); }
    setBusy(false);
  };

  if (loading) return <LoadingSpinner />;
  if (!detail) return <View style={styles.container}><Text style={styles.notFound}>Transaction not found</Text></View>;

  const progress = {'Pending': 10, 'AwaitingFunding': 20, 'Funded': 30, 'InProgress': 50, 'Delivered': 70, 'Released': 100, 'Completed': 100, 'Cancelled': 100}[detail.status] || 5;

  function getEventTime(key: string, txn: TransactionDetail): string | null {
    if (key === 'Created' && txn.createdAt) return new Date(txn.createdAt).toLocaleString();
    if (key === 'Funded' && txn.fundedAt) return new Date(txn.fundedAt).toLocaleString();
    if (key === 'InProgress' && (txn as any).inProgressAt) return new Date((txn as any).inProgressAt).toLocaleString();
    if (key === 'Delivered' && txn.deliveredAt) return new Date(txn.deliveredAt).toLocaleString();
    if (key === 'Released' && txn.releasedAt) return new Date(txn.releasedAt).toLocaleString();
    if (txn.events) {
      const evt = txn.events.find((e: TransactionEvent) => e.toStatus === key);
      if (evt) return new Date(evt.createdAt).toLocaleString();
    }
    return null;
  }

  function buildMobileTimeline(txn: TransactionDetail) {
    const currentIdx = statusOrder.indexOf(txn.status);
    const isTerminal = txn.status === 'Cancelled' || txn.status === 'Refunded' || txn.status === 'Disputed';

    return (
      <View style={{position:'relative', paddingLeft: 28}}>
        <View style={{position:'absolute', left: 11, top: 10, bottom: 10, width: 2, backgroundColor: '#30363d', borderRadius: 1}} />

        {stageDefs.map((s, i) => {
          const isCompleted = i < currentIdx;
          const isActive = i === currentIdx && currentIdx >= 0 && !isTerminal;

          if (isTerminal && i > currentIdx) return null;

          const dotColor = isCompleted ? Colors.success : isActive ? Colors.warning : Colors.light.textMuted;
          const dotBg = isCompleted ? Colors.success : isActive ? Colors.warning : '#161b22';
          const titleColor = isCompleted ? Colors.success : isActive ? Colors.warning : Colors.light.textMuted;
          const dotSize = isActive ? 14 : 12;
          const eventTime = getEventTime(s.key, txn);

          return (
            <View key={s.key} style={{paddingBottom: 20, position:'relative'}}>
              <View style={{
                position:'absolute', left: -22, top: 3,
                width: dotSize, height: dotSize, borderRadius: dotSize/2,
                backgroundColor: dotBg, borderWidth: 2, borderColor: dotColor,
                alignItems:'center', justifyContent:'center',
                ...(isActive ? {shadowColor: Colors.warning, shadowOffset: {width:0,height:0}, shadowOpacity:0.5, shadowRadius: 6, elevation: 6} : {}),
              }}>
                {isCompleted ? <View style={{width:6,height:6,borderRadius:3,backgroundColor:'#fff'}} /> : null}
              </View>
              <View style={{paddingLeft: 4}}>
                <Text style={{fontSize: 14, fontWeight: '600', color: titleColor}}>{s.label}</Text>
                {eventTime ? <Text style={{fontSize: 11, color: Colors.light.textMuted, marginTop: 1}}>{eventTime}</Text> : null}
                {getStageDesc(s.key, isCompleted, isActive) ? (
                  <Text style={{fontSize: 12, color: Colors.light.textMuted, lineHeight: 16, marginTop: 2}}>
                    {getStageDesc(s.key, isCompleted, isActive)}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}

        {(txn.status === 'Cancelled' || txn.status === 'Refunded' || txn.status === 'Disputed') ? (
          <View style={{paddingBottom: 0, position:'relative'}}>
            <View style={{position:'absolute', left: -22, top: 3, width: 12, height: 12, borderRadius: 6,
              backgroundColor: Colors.danger, borderWidth: 2, borderColor: Colors.danger,
              alignItems:'center', justifyContent:'center'}}>
              <View style={{width:6,height:2,backgroundColor:'#fff',borderRadius:1}} />
            </View>
            <View style={{paddingLeft: 4}}>
              <Text style={{fontSize: 14, fontWeight: '600', color: Colors.danger}}>
                {txn.status === 'Disputed' ? 'Disputed' : txn.status}
              </Text>
              <Text style={{fontSize: 12, color: Colors.light.textMuted, marginTop: 2}}>
                {txn.status === 'Disputed' ? 'A dispute has been opened' : 'Transaction ' + txn.status.toLowerCase()}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <Text style={styles.ref}>{detail.reference}</Text>
          <StatusBadge status={detail.status} />
        </View>
        <Text style={styles.amount}>{detail.amount.toLocaleString()} <Text style={styles.currency}>{detail.currency}</Text></Text>
        {detail.description && (() => {
          var p = parseDescription(detail.description);
          return (
            <View style={styles.descWrap}>
              {p.category ? <Text style={styles.descCategory}>{p.category}</Text> : null}
              <Text style={styles.desc}>{p.text}</Text>
            </View>
          );
        })()}
      </View>

      {/* Deadline Timer — shown for active escrows */}
      {['Funded', 'InProgress', 'Delivered'].includes(detail.status) && (
        <DeadlineTimer
          deliveredAt={detail.deliveredAt}
          timelineDays={detail.timelineDays}
          createdAt={detail.createdAt}
          status={detail.status}
        />
      )}

      <View style={styles.detailCard}>
        <Text style={styles.sectionTitle}>Details</Text>
        {[
          {l: 'Buyer', v: detail.buyerName || detail.buyerId?.slice(0, 8) + '...'},
          {l: 'Seller', v: detail.sellerName || detail.sellerId?.slice(0, 8) + '...'},
          {l: 'Created', v: new Date(detail.createdAt).toLocaleString()},
          {l: 'Timeline', v: detail.timelineDays + ' days'},
          detail.fundedAt ? {l: 'Funded', v: new Date(detail.fundedAt).toLocaleString()} : null,
          detail.deliveredAt ? {l: 'Delivered', v: new Date(detail.deliveredAt).toLocaleString()} : null,
          detail.releasedAt ? {l: 'Released', v: new Date(detail.releasedAt).toLocaleString()} : null,
          ...(detail.sellerTrustScore != null ? [{l: 'Seller Trust', v: detail.sellerTrustScore.toFixed(0)}] : []),
          ...(detail.buyerTrustScore != null ? [{l: 'Buyer Trust', v: detail.buyerTrustScore.toFixed(0)}] : []),
        ].filter(Boolean).map((r: any, i) => (
          <View key={i} style={styles.detailRow}>
            <Text style={styles.detailLabel}>{r.l}</Text>
            <Text style={styles.detailValue}>{r.v}</Text>
          </View>
        ))}
        <View style={styles.trustSection}>
          <Text style={styles.trustBadge}> Funds in Escrow</Text>
          <Text style={styles.trustBadge}> Immutable Ledger</Text>
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        {/* ── Dispatch (Seller only, Funded status) ──────────────── */}
        {detail.status === 'Funded' && isSeller && !showDispatchForm && (
          <TouchableOpacity style={styles.btnPrimary}
            onPress={() => setShowDispatchForm(true)} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Start Delivery</Text>}
          </TouchableOpacity>
        )}

        {detail.status === 'Funded' && isSeller && showDispatchForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Dispatch Details</Text>

            {/* Dispatch Type selector */}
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

            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleSubmitDispatch}
                disabled={busy || !riderName.trim() || !riderPhone.trim()}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Submit Dispatch</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => setShowDispatchForm(false)}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Fund (Buyer only, AwaitingFunding) ────────────────── */}
        {detail.status === 'AwaitingFunding' && (
          <TouchableOpacity style={styles.btnPrimary} onPress={() => handleAction(() => escrowApi.fund(id), 'Transaction funded!')} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Fund Transaction</Text>}
          </TouchableOpacity>
        )}

        {/* ── Release (Seller, Delivered) ───────────────────────── */}
        {detail.status === 'Delivered' && (
          <>
            <TextInput style={styles.input} value={settlementRef} onChangeText={setSettlementRef}
              placeholder="Settlement reference..." placeholderTextColor={Colors.dark.textMuted} />
            <TouchableOpacity style={styles.btnPrimary} onPress={() => handleAction(() => escrowApi.release(id, {settlementReference: settlementRef}), 'Funds released!')} disabled={busy || !settlementRef.trim()}>
              {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Release Funds</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Cancel (Buyer only, Funded) ──────────────────────── */}
        {detail.status === 'Funded' && !isSeller && (
          <>
            <TextInput style={styles.input} value={cancelReason} onChangeText={setCancelReason}
              placeholder="Cancel reason..." placeholderTextColor={Colors.dark.textMuted} />
            <TouchableOpacity style={styles.btnDanger} onPress={() => handleAction(() => escrowApi.cancel(id, {reason: cancelReason}), 'Cancelled!')} disabled={busy || !cancelReason.trim()}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Cancel Transaction</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Cancel (Seller, AwaitingFunding) ─────────────────── */}
        {detail.status === 'AwaitingFunding' && (
          <>
            <TextInput style={styles.input} value={cancelReason} onChangeText={setCancelReason}
              placeholder="Cancel reason..." placeholderTextColor={Colors.dark.textMuted} />
            <TouchableOpacity style={styles.btnDanger} onPress={() => handleAction(() => escrowApi.cancel(id, {reason: cancelReason}), 'Cancelled!')} disabled={busy || !cancelReason.trim()}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Cancel Transaction</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Dispute (either party) ───────────────────────────── */}
        {['Delivered', 'InProgress', 'Funded'].includes(detail.status) && (
          <TouchableOpacity style={styles.btnDanger} onPress={() => handleAction(() => escrowApi.dispute(id), 'Dispute opened.')} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Open Dispute</Text>}
          </TouchableOpacity>
        )}
      </View>

      {error ? <View style={styles.alert}><Text style={styles.alertDanger}>{error}</Text></View> : null}
      {success ? <View style={styles.alertSuccess}><Text style={styles.alertSuccessText}>{success}</Text></View> : null}

      {/* Progress Bar */}
      <View style={styles.progressCard}>
        <View style={styles.progressHeader}><Text style={styles.progressLabel}>Progress</Text><Text style={styles.progressPct}>{progress}%</Text></View>
        <View style={styles.progressBar}><View style={[styles.progressFill, {width: `${progress}%`}, progress >= 100 && {backgroundColor: Colors.success}]} /></View>
        <View style={styles.progressLabels}><Text style={styles.progressEnd}>Created</Text><Text style={styles.progressEnd}>Released</Text></View>
      </View>

      {/* Timeline — Stage-based chained view */}
      <View style={styles.timelineCard}>
        <Text style={styles.sectionTitle}>Timeline</Text>
        {buildMobileTimeline(detail)}
      </View>

      {/* Receipt — shown for released/completed transactions */}
      {(detail.status === 'Released' || detail.status === 'Completed') && (
        <View style={styles.receiptCard}>
          <View style={styles.receiptHeader}>
            <Text style={styles.receiptTitle}>Receipt</Text>
            <View style={styles.receiptVerifiedBadge}>
              <Text style={styles.receiptVerifiedText}>✓ Verified</Text>
            </View>
          </View>

          {receiptLoading ? (
            <ActivityIndicator color={Colors.accent} style={{marginVertical: Spacing.lg}} />
          ) : receipt ? (
            <>
              <View style={styles.receiptRefRow}>
                <Text style={styles.receiptRefLabel}>Receipt #</Text>
                <Text style={styles.receiptRefValue}>{receipt.receiptReference}</Text>
              </View>

              <View style={styles.receiptDivider} />

              <View style={styles.receiptAmountRow}>
                <Text style={styles.receiptAmountLabel}>Total Amount</Text>
                <Text style={styles.receiptAmount}>
                  {receipt.amount.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })} <Text style={styles.receiptCurrency}>{receipt.currency}</Text>
                </Text>
              </View>

              <View style={styles.receiptDivider} />

              {/* Fee breakdown */}
              {receipt.platformFee != null && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Platform Fee (2%)</Text>
                  <Text style={[styles.receiptValue, {color: Colors.warning}]}>
                    -{receipt.platformFee.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}
                  </Text>
                </View>
              )}
              {receipt.netAmount != null && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Net Payout</Text>
                  <Text style={[styles.receiptValue, {color: Colors.success}]}>
                    {receipt.netAmount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}
                  </Text>
                </View>
              )}
              <View style={styles.receiptDivider} />

              {receipt.paystackReference && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Reference</Text>
                  <Text style={styles.receiptValue}>{receipt.paystackReference}</Text>
                </View>
              )}
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>Status</Text>
                <Text style={[styles.receiptValue, {color: Colors.success}]}>{receipt.status}</Text>
              </View>
              {receipt.paidAt && (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Paid At</Text>
                  <Text style={styles.receiptValue}>
                    {new Date(receipt.paidAt).toLocaleString()}
                  </Text>
                </View>
              )}
              <View style={styles.receiptRow}>
                <Text style={styles.receiptLabel}>Generated</Text>
                <Text style={styles.receiptValue}>
                  {new Date(receipt.generatedAt).toLocaleString()}
                </Text>
              </View>

              <View style={styles.receiptFooter}>
                <Text style={styles.receiptFooterText}>
                  This is an official receipt for this transaction.{"\n"}
                  Funds have been released to the seller.
                </Text>
              </View>
            </>
          ) : (
            <View style={styles.receiptEmpty}>
              <Text style={styles.receiptEmptyIcon}>📄</Text>
              <Text style={styles.receiptEmptyText}>Receipt not yet available</Text>
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  headerCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.md},
  ref: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  amount: {fontSize: 36, fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.sm},
  currency: {fontSize: FontSize.xl, fontWeight: '500', color: Colors.light.textSecondary},
  desc: {color: Colors.light.textSecondary, fontSize: FontSize.md},
  descWrap: {marginBottom: 4},
  descCategory: {fontSize: 11, color: Colors.light.textMuted, marginBottom: 2},
  notFound: {color: Colors.light.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  detailCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md},
  detailRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.sm},
  detailLabel: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  detailValue: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.text},
  trustSection: {flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg},
  trustBadge: {fontSize: FontSize.xs, color: Colors.accent, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: Colors.accentLight, borderRadius: Radius.sm, overflow: 'hidden'},
  actions: {gap: Spacing.md, marginBottom: Spacing.lg},
  input: {backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md},
  btnPrimary: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  btnPrimaryText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  btnDanger: {backgroundColor: Colors.danger, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  btnDangerText: {color: '#fff', fontWeight: '700', fontSize: FontSize.xl},
  alert: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.md},
  alertDanger: {color: Colors.danger, fontSize: FontSize.md},
  alertSuccess: {backgroundColor: Colors.successLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.md},
  alertSuccessText: {color: Colors.success, fontSize: FontSize.md},
  progressCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  progressHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  progressLabel: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
  progressPct: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.light.text},
  progressBar: {height: 6, backgroundColor: '#0d1117', borderRadius: 3, overflow: 'hidden'},
  progressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 3},
  progressLabels: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  progressEnd: {fontSize: 11, color: Colors.light.textMuted},
  timelineCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  timelineItem: {flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.sm},
  timelineDot: {width: 12, height: 12, borderRadius: 6, marginTop: 4},
  timelineContent: {flex: 1},
  timelineStatus: {fontWeight: '600', fontSize: FontSize.md, color: Colors.light.text},
  timelineDate: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: 2},
  timelineNotes: {fontSize: FontSize.xs, color: Colors.light.textSecondary, marginTop: 2},

  // Dispatch form styles
  dispatchForm: {
    backgroundColor: '#0f1525',
    borderWidth: 1,
    borderColor: '#1e2a45',
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  dispatchTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.light.text,
    marginBottom: Spacing.sm,
  },
  dispatchTypeRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  dispatchTypeBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: '#30363d',
    backgroundColor: '#0d1117',
  },
  dispatchTypeActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  dispatchTypeText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.light.textSecondary,
  },
  dispatchTypeTextActive: {
    color: Colors.accent,
  },
  ackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  ackCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#30363d',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0d1117',
  },
  ackCheckboxActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accent,
  },
  ackCheckmark: {
    fontSize: 12,
    color: '#000',
    fontWeight: '700',
  },
  ackLabel: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.light.textSecondary,
    lineHeight: 16,
  },
  dispatchActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  btnOutline: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: '#30363d',
    padding: Spacing.lg,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  btnOutlineText: {
    color: Colors.light.textMuted,
    fontWeight: '600',
    fontSize: FontSize.xl,
  },

  // Receipt styles
  receiptCard: {
    backgroundColor: '#0f1525',
    borderWidth: 1,
    borderColor: '#1e2a45',
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
  },
  receiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  receiptTitle: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.light.text,
  },
  receiptVerifiedBadge: {
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  receiptVerifiedText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.success,
  },
  receiptRefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  receiptRefLabel: {
    fontSize: FontSize.sm,
    color: Colors.light.textMuted,
  },
  receiptRefValue: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.accent,
    fontFamily: 'monospace',
  },
  receiptDivider: {
    height: 1,
    backgroundColor: '#1e2a45',
    marginVertical: Spacing.md,
  },
  receiptAmountRow: {
    alignItems: 'center',
    marginVertical: Spacing.sm,
  },
  receiptAmountLabel: {
    fontSize: FontSize.xs,
    color: Colors.light.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  receiptAmount: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.light.text,
    letterSpacing: -0.5,
  },
  receiptCurrency: {
    fontSize: FontSize.lg,
    fontWeight: '500',
    color: Colors.light.textSecondary,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  receiptLabel: {
    fontSize: FontSize.sm,
    color: Colors.light.textMuted,
  },
  receiptValue: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    color: Colors.light.text,
  },
  receiptFooter: {
    marginTop: Spacing.lg,
    backgroundColor: 'rgba(34,197,94,0.05)',
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.15)',
  },
  receiptFooterText: {
    fontSize: 11,
    color: Colors.light.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  receiptEmpty: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
  },
  receiptEmptyIcon: {
    fontSize: 36,
    marginBottom: Spacing.sm,
  },
  receiptEmptyText: {
    fontSize: FontSize.sm,
    color: Colors.light.textMuted,
  },
});
