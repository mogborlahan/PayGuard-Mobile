import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Modal} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {
  TransactionDetail, TransactionEvent, PaymentReceiptResult, SubmitDispatchRequest,
  DeliveryRecordDetailResult, ReturnRecordResult, SubmitReturnDispatchRequest,
} from '../../types';
import {Icons} from '../../icons';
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
  const {id, focusAction} = route.params;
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

  // ── Delivery & Return records ──────────────────────────────────────
  const [deliveryRecord, setDeliveryRecord] = useState<DeliveryRecordDetailResult | null>(null);
  const [returnRecord, setReturnRecord] = useState<ReturnRecordResult | null>(null);

  // ── PIN confirmation state ─────────────────────────────────────────
  const [showPinForm, setShowPinForm] = useState(false);
  const [deliveryPin, setDeliveryPin] = useState('');

  // ── DTMF mock form state ──────────────────────────────────────────
  const [showDtmfForm, setShowDtmfForm] = useState(false);
  const [dtmfCallSid, setDtmfCallSid] = useState('');
  const [dtmfDigits, setDtmfDigits] = useState('');
  const [dtmfIsDispatchLeg, setDtmfIsDispatchLeg] = useState(true);

  // ── Return dispatch form state ────────────────────────────────────
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [retRiderName, setRetRiderName] = useState('');
  const [retRiderPhone, setRetRiderPhone] = useState('');
  const [retStation, setRetStation] = useState('');
  const [retPhotoUrl, setRetPhotoUrl] = useState('');

  // ── Return PIN state ─────────────────────────────────────────────
  const [showReturnPinForm, setShowReturnPinForm] = useState(false);
  const [returnPin, setReturnPin] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const data = await escrowApi.getDetail(id);
        if (mountedRef.current) setDetail(data);

        // Auto-fetch delivery and return records
        let del, ret;
        try { del = await escrowApi.getDeliveryRecord(id); } catch {}
        try { ret = await escrowApi.getReturnRecord(id); } catch {}
        if (mountedRef.current) {
          setDeliveryRecord(del ?? null);
          setReturnRecord(ret ?? null);
        }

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

  // Dashboard row CTA focus: open the matching action form ONCE per screen
  // mount (e.g., 'dispatch' opens the seller dispatch form, 'confirm' opens
  // the buyer delivery-PIN form). Non-form actions (fund/release/dispute)
  // already render their buttons inline — no auto-trigger needed.
  const focusAppliedRef = useRef(false);
  useEffect(() => {
    if (!detail || !focusAction || focusAppliedRef.current) return;
    if (focusAction === 'dispatch' && detail.status === 'Funded' && isSeller) {
      setShowDispatchForm(true);
      focusAppliedRef.current = true;
    } else if (focusAction === 'confirm' && detail.status === 'InProgress' && !isSeller) {
      setShowPinForm(true);
      focusAppliedRef.current = true;
    }
  }, [detail, focusAction, isSeller]);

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

  // ── IVR Actions ──────────────────────────────────────────────────
  const handleTriggerDispatchCall = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.triggerDispatchCall(id);
      setSuccess('Dispatch call connected!');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Call failed'); }
    setBusy(false);
  };

  const handleInitiateDeliveryCall = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.initiateDeliveryCall(id);
      setSuccess('Delivery IVR initiated!');
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Call failed'); }
    setBusy(false);
  };

  const handleStillWaiting = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.stillWaiting(id);
      setSuccess('Still waiting ping sent. Overdue timer extended.');
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Ping failed'); }
    setBusy(false);
  };

  // ── PIN Confirmation ─────────────────────────────────────────────
  const handleConfirmDeliveryByPin = async () => {
    if (!deliveryPin || deliveryPin.length !== 6 || !/^[0-9]{6}$/.test(deliveryPin)) {
      setError('Please enter a valid 6-digit PIN');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.confirmDeliveryByPin(id, deliveryPin);
      setSuccess('Delivery confirmed!');
      setShowPinForm(false);
      setDeliveryPin('');
      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'PIN confirmation failed'); }
    setBusy(false);
  };

  // ── DTMF Mock ────────────────────────────────────────────────────
  const handleSubmitDtmf = async () => {
    if (!dtmfCallSid.trim()) { setError('Call SID is required'); return; }
    if (!dtmfDigits || dtmfDigits.length !== 4 || !/^[0-9]{4}$/.test(dtmfDigits)) {
      setError('Please enter a valid 4-digit PIN');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      const res = await escrowApi.mockEnterDtmf(dtmfCallSid.trim(), dtmfDigits, dtmfIsDispatchLeg);
      setSuccess(res?.verified ? 'DTMF verified! PIN correct.' : 'DTMF submitted. PIN incorrect.');
      setShowDtmfForm(false);
      setDtmfCallSid(''); setDtmfDigits('');
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'DTMF failed'); }
    setBusy(false);
  };

  // ── Reissue Delivery ─────────────────────────────────────────────
  const handleReissueDelivery = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.reissueDelivery(id);
      setSuccess('Delivery reissued!');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Reissue failed'); }
    setBusy(false);
  };

  // ── Return Flow ──────────────────────────────────────────────────
  const handleSubmitReturn = async () => {
    if (!retRiderName.trim() || !retRiderPhone.trim()) {
      setError('Rider name and phone are required');
      return;
    }
    if (!retPhotoUrl.trim()) {
      setError('Handoff photo URL is required');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      const req: SubmitReturnDispatchRequest = {
        riderOrBusName: retRiderName.trim(),
        riderOrBusPhone: retRiderPhone.trim(),
        pickupStationName: retStation.trim() || undefined,
        handoffPhotoUrl: retPhotoUrl.trim(),
        handoffPhotoTakenAt: new Date().toISOString(),
      };
      await escrowApi.submitReturnDispatch(id, req);
      setSuccess('Return dispatched!');
      setShowReturnForm(false);
      setRetRiderName(''); setRetRiderPhone(''); setRetStation(''); setRetPhotoUrl('');
      const r = await escrowApi.getReturnRecord(id);
      if (mountedRef.current) setReturnRecord(r);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Return dispatch failed'); }
    setBusy(false);
  };

  const handleConfirmReturnByPin = async () => {
    if (!returnPin || returnPin.length !== 6 || !/^[0-9]{6}$/.test(returnPin)) {
      setError('Please enter a valid 6-digit PIN');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.confirmReturnByPin(id, returnPin);
      setSuccess('Return confirmed! Refund will proceed.');
      setShowReturnPinForm(false);
      setReturnPin('');
      const r = await escrowApi.getReturnRecord(id);
      if (mountedRef.current) setReturnRecord(r);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'PIN confirmation failed'); }
    setBusy(false);
  };

  // ── Mock Actions ─────────────────────────────────────────────────
  const [showMockActions, setShowMockActions] = useState(false);

  const handleMockFund = async () => {
    handleAction(() => escrowApi.mockFund(id), 'Mock fund complete!');
  };

  const handleMockDispatch = async () => {
    handleAction(() => escrowApi.mockDispatch(id), 'Mock dispatch complete!');
  };

  const handleMockConfirmDelivery = async () => {
    handleAction(() => escrowApi.mockConfirmDelivery(id), 'Mock delivery confirmed!');
  };

  const handleMockRelease = async () => {
    handleAction(() => escrowApi.mockRelease(id), 'Mock release complete!');
  };

  const handleDisputeReturnCondition = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.disputeReturnCondition(id);
      setSuccess('Return condition disputed. Admin will review.');
      const r = await escrowApi.getReturnRecord(id);
      if (mountedRef.current) setReturnRecord(r);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Failed to dispute'); }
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
        <View style={{position:'absolute', left: 11, top: 10, bottom: 10, width: 2, backgroundColor: Colors.dark.border, borderRadius: 1}} />

        {stageDefs.map((s, i) => {
          const isCompleted = i < currentIdx;
          const isActive = i === currentIdx && currentIdx >= 0 && !isTerminal;

          if (isTerminal && i > currentIdx) return null;

          const dotColor = isCompleted ? Colors.success : isActive ? Colors.warning : Colors.dark.textMuted;
          const dotBg = isCompleted ? Colors.success : isActive ? Colors.warning : Colors.dark.surface;
          const titleColor = isCompleted ? Colors.success : isActive ? Colors.warning : Colors.dark.textMuted;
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
                {eventTime ? <Text style={{fontSize: 11, color: Colors.dark.textMuted, marginTop: 1}}>{eventTime}</Text> : null}
                {getStageDesc(s.key, isCompleted, isActive) ? (
                  <Text style={{fontSize: 12, color: Colors.dark.textMuted, lineHeight: 16, marginTop: 2}}>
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
              <Text style={{fontSize: 12, color: Colors.dark.textMuted, marginTop: 2}}>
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
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>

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
          <Text style={styles.trustBadge}> Escrow Protected</Text>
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

        {/* ── IVR: Trigger Dispatch Call (Seller, InProgress with delivery) ── */}
        {detail.status === 'InProgress' && isSeller && deliveryRecord && deliveryRecord.status === 'DispatchPinIssued' && (
          <TouchableOpacity style={styles.btnPrimary} onPress={handleTriggerDispatchCall} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}> Call Rider (IVR)</Text>}
          </TouchableOpacity>
        )}

        {/* ── IVR: Initiate Delivery Call (Buyer, InProgress with delivery in transit) ── */}
        {detail.status === 'InProgress' && !isSeller && deliveryRecord && (deliveryRecord.status === 'InTransit' || deliveryRecord.status === 'DispatchConfirmed') && (
          <TouchableOpacity style={styles.btnPrimary} onPress={handleInitiateDeliveryCall} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}> Initiate Delivery IVR</Text>}
          </TouchableOpacity>
        )}

        {/* ── Still Waiting (Buyer, InProgress with delivery in transit) ── */}
        {detail.status === 'InProgress' && !isSeller && deliveryRecord && (deliveryRecord.status === 'InTransit' || deliveryRecord.status === 'DispatchConfirmed') && (
          <TouchableOpacity style={styles.btnOutline} onPress={handleStillWaiting} disabled={busy}>
            {busy ? <ActivityIndicator color={Colors.dark.textMuted} /> : <Text style={styles.btnOutlineText}> Still Waiting</Text>}
          </TouchableOpacity>
        )}

        {/* ── PIN Delivery Confirmation (Buyer, InProgress with dispatch submitted) ── */}
        {detail.status === 'InProgress' && !isSeller && !showPinForm && (
          <TouchableOpacity style={styles.btnPrimary} onPress={() => setShowPinForm(true)} disabled={busy}>
            <Text style={styles.btnPrimaryText}>Enter PIN to Confirm</Text>
          </TouchableOpacity>
        )}

        {detail.status === 'InProgress' && !isSeller && showPinForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Confirm Delivery</Text>
            <Text style={{color: Colors.dark.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md}}>
              Enter the 6-digit delivery PIN you received from the rider.
            </Text>
            <TextInput style={[styles.input, {fontSize: 24, letterSpacing: 8, textAlign: 'center', fontFamily: 'monospace'}]}
              value={deliveryPin} onChangeText={setDeliveryPin}
              placeholder="000000" maxLength={6} keyboardType="number-pad"
              placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleConfirmDeliveryByPin}
                disabled={busy || deliveryPin.length !== 6}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Confirm Delivery</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => { setShowPinForm(false); setDeliveryPin(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── DTMF Mock Form (any party, when delivery call in progress) ── */}
        {deliveryRecord && (deliveryRecord.status === 'DispatchCallInProgress' || deliveryRecord.status === 'DeliveryCallInProgress') && !showDtmfForm && (
          <TouchableOpacity style={styles.btnOutline} onPress={() => setShowDtmfForm(true)} disabled={busy}>
            <Text style={styles.btnOutlineText}>Enter DTMF (Mock)</Text>
          </TouchableOpacity>
        )}

        {showDtmfForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Mock DTMF Entry</Text>
            <Text style={{color: Colors.dark.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md}}>
              Simulate entering DTMF digits for testing.
            </Text>
            <TextInput style={styles.input} value={dtmfCallSid} onChangeText={setDtmfCallSid}
              placeholder="Call SID" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={[styles.input, {fontSize: 24, letterSpacing: 8, textAlign: 'center', fontFamily: 'monospace'}]}
              value={dtmfDigits} onChangeText={setDtmfDigits}
              placeholder="1234" maxLength={4} keyboardType="number-pad"
              placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.dispatchTypeRow}>
              <TouchableOpacity style={[styles.dispatchTypeBtn, dtmfIsDispatchLeg && styles.dispatchTypeActive]}
                onPress={() => setDtmfIsDispatchLeg(true)}>
                <Text style={[styles.dispatchTypeText, dtmfIsDispatchLeg && styles.dispatchTypeTextActive]}>Dispatch</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.dispatchTypeBtn, !dtmfIsDispatchLeg && styles.dispatchTypeActive]}
                onPress={() => setDtmfIsDispatchLeg(false)}>
                <Text style={[styles.dispatchTypeText, !dtmfIsDispatchLeg && styles.dispatchTypeTextActive]}>Delivery</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleSubmitDtmf}
                disabled={busy || !dtmfCallSid.trim() || dtmfDigits.length !== 4}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Submit DTMF</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => { setShowDtmfForm(false); setDtmfCallSid(''); setDtmfDigits(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Reissue Delivery (when delivery locked) ───────────── */}
        {deliveryRecord && deliveryRecord.status === 'DispatchLocked' && deliveryRecord.hasReissueAvailable && (
          <TouchableOpacity style={styles.btnPrimary} onPress={handleReissueDelivery} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Reissue Delivery</Text>}
          </TouchableOpacity>
        )}

        {/* ── Dispute (either party) ───────────────────────────── */}
        {['Delivered', 'InProgress', 'Funded'].includes(detail.status) && (
          <TouchableOpacity style={styles.btnDanger} onPress={() => handleAction(() => escrowApi.dispute(id), 'Dispute opened.')} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Open Dispute</Text>}
          </TouchableOpacity>
        )}

        {/* ── Return: Submit Return Dispatch (Buyer, when return required) ── */}
        {returnRecord && returnRecord.status === 'ReturnRequired' && !isSeller && !showReturnForm && (
          <TouchableOpacity style={styles.btnWarning} onPress={() => setShowReturnForm(true)} disabled={busy}>
            <Text style={styles.btnWarningText}>Submit Return Dispatch</Text>
          </TouchableOpacity>
        )}

        {showReturnForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Return Dispatch</Text>
            <TextInput style={styles.input} value={retRiderName} onChangeText={setRetRiderName}
              placeholder="Rider name *" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={retRiderPhone} onChangeText={setRetRiderPhone}
              placeholder="Rider phone *" keyboardType="phone-pad" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={retStation} onChangeText={setRetStation}
              placeholder="Pickup station (optional)" placeholderTextColor={Colors.dark.textMuted} />
            <TextInput style={styles.input} value={retPhotoUrl} onChangeText={setRetPhotoUrl}
              placeholder="Handoff photo URL *" placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleSubmitReturn}
                disabled={busy || !retRiderName.trim() || !retRiderPhone.trim() || !retPhotoUrl.trim()}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Submit Return</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => { setShowReturnForm(false); setRetRiderName(''); setRetRiderPhone(''); setRetStation(''); setRetPhotoUrl(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Return: Confirm Return Receipt (Seller, when return dispatched) ── */}
        {returnRecord && returnRecord.status === 'ReturnDispatchSubmitted' && isSeller && !showReturnPinForm && (
          <TouchableOpacity style={styles.btnPrimary} onPress={() => setShowReturnPinForm(true)} disabled={busy}>
            <Text style={styles.btnPrimaryText}>Confirm Return Receipt</Text>
          </TouchableOpacity>
        )}

        {showReturnPinForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Confirm Return Receipt</Text>
            <Text style={{color: Colors.dark.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md}}>
              Enter the 6-digit return PIN you received from the buyer.
            </Text>
            <TextInput style={[styles.input, {fontSize: 24, letterSpacing: 8, textAlign: 'center', fontFamily: 'monospace'}]}
              value={returnPin} onChangeText={setReturnPin}
              placeholder="000000" maxLength={6} keyboardType="number-pad"
              placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleConfirmReturnByPin}
                disabled={busy || returnPin.length !== 6}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Confirm Receipt</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => { setShowReturnPinForm(false); setReturnPin(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Return: Dispute Return Condition (Seller, after return receipt) ── */}
        {returnRecord && (returnRecord.status === 'ReturnDispatchSubmitted' || returnRecord.status === 'ReturnReceiptConfirmed') && isSeller && !returnRecord.sellerDisputedCondition && (
          <TouchableOpacity style={styles.btnDanger} onPress={handleDisputeReturnCondition} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Dispute Item Condition</Text>}
          </TouchableOpacity>
        )}
      </View>

      {/* ── Mock Actions (testing shortcuts) ──────────────────────── */}
      <TouchableOpacity
        style={styles.mockToggle}
        onPress={() => setShowMockActions(!showMockActions)}>
        <Text style={styles.mockToggleText}>
          {showMockActions ? '▾ Hide Mock Actions' : '▸ Mock Actions (Testing)'}
        </Text>
      </TouchableOpacity>

      {showMockActions && (
        <View style={styles.mockSection}>
          <View style={styles.mockRow}>
            {detail.status === 'AwaitingFunding' && (
              <TouchableOpacity style={styles.mockBtn} onPress={handleMockFund} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.mockBtnText}>M-Fund</Text>}
              </TouchableOpacity>
            )}
            {detail.status === 'Funded' && (
              <TouchableOpacity style={styles.mockBtn} onPress={handleMockDispatch} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.mockBtnText}>M-Dispatch</Text>}
              </TouchableOpacity>
            )}
            {detail.status === 'InProgress' && (
              <TouchableOpacity style={styles.mockBtn} onPress={handleMockConfirmDelivery} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.mockBtnText}>M-Confirm</Text>}
              </TouchableOpacity>
            )}
            {detail.status === 'Delivered' && (
              <TouchableOpacity style={styles.mockBtn} onPress={handleMockRelease} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.mockBtnText}>M-Release</Text>}
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.mockHint}>
            One-click mock actions for testing. Skips real payment/dispatch flows.
          </Text>
        </View>
      )}

      {error ? <View style={styles.alert}><Text style={styles.alertDanger}>{error}</Text></View> : null}
      {success ? <View style={styles.alertSuccess}><Text style={styles.alertSuccessText}>{success}</Text></View> : null}

      {/* ── Delivery Record ────────────────────────────────────────── */}
      {deliveryRecord && deliveryRecord.status !== 'AwaitingDispatch' && (
        <View style={styles.detailCard}>
          <Text style={styles.sectionTitle}>Delivery Details</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Dispatch Type</Text>
            <Text style={styles.detailValue}>{deliveryRecord.dispatchType}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Rider / Bus</Text>
            <Text style={styles.detailValue}>{deliveryRecord.riderOrBusName} ({deliveryRecord.riderOrBusPhone})</Text>
          </View>
          {deliveryRecord.pickupStationName ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Pickup Station</Text>
              <Text style={styles.detailValue}>{deliveryRecord.pickupStationName}</Text>
            </View>
          ) : null}
          {deliveryRecord.formalCourierName ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Courier</Text>
              <Text style={styles.detailValue}>{deliveryRecord.formalCourierName} {deliveryRecord.formalCourierTrackingCode ? `(${deliveryRecord.formalCourierTrackingCode})` : ''}</Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Status</Text>
            <StatusBadge status={deliveryRecord.status} size="sm" />
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Dispatched</Text>
            <Text style={styles.detailValue}>{new Date(deliveryRecord.dispatchedAt).toLocaleString()}</Text>
          </View>
          {deliveryRecord.confirmedAt ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Confirmed</Text>
              <Text style={styles.detailValue}>{new Date(deliveryRecord.confirmedAt).toLocaleString()}</Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Still Waiting Pings</Text>
            <Text style={styles.detailValue}>{deliveryRecord.stillWaitingPingCount} (last: {deliveryRecord.lastStillWaitingPing ? new Date(deliveryRecord.lastStillWaitingPing).toLocaleString() : 'None'})</Text>
          </View>
          {deliveryRecord.handoffPhotoUrl ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Handoff Photo</Text>
              <Text style={[styles.detailValue, {color: Colors.accent}]}>{deliveryRecord.handoffPhotoUrl}</Text>
            </View>
          ) : null}
        </View>
      )}

      {/* ── Return Record ──────────────────────────────────────────── */}
      {returnRecord && returnRecord.faultParty && returnRecord.faultParty !== 'None' && returnRecord.status && returnRecord.status !== 'None' && (
        <View style={styles.detailCard}>
          <Text style={styles.sectionTitle}>Return Details</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Status</Text>
            <StatusBadge status={returnRecord.status} size="sm" />
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Fault Party</Text>
            <Text style={styles.detailValue}>{returnRecord.faultParty}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Cost Responsibility</Text>
            <Text style={styles.detailValue}>{returnRecord.costResponsibility || '-'}</Text>
          </View>
          {returnRecord.returnDeadline ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Return Deadline</Text>
              <Text style={styles.detailValue}>{new Date(returnRecord.returnDeadline).toLocaleString()}</Text>
            </View>
          ) : null}
          {returnRecord.riderOrBusName ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Rider / Bus</Text>
              <Text style={styles.detailValue}>{returnRecord.riderOrBusName} ({returnRecord.riderOrBusPhone})</Text>
            </View>
          ) : null}
          {returnRecord.handoffPhotoUrl ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Handoff Photo</Text>
              <Text style={[styles.detailValue, {color: Colors.accent}]}>{returnRecord.handoffPhotoUrl}</Text>
            </View>
          ) : null}
          {returnRecord.dispatchedAt ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Dispatched</Text>
              <Text style={styles.detailValue}>{new Date(returnRecord.dispatchedAt).toLocaleString()}</Text>
            </View>
          ) : null}
          {returnRecord.confirmedAt ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Confirmed</Text>
              <Text style={styles.detailValue}>{new Date(returnRecord.confirmedAt).toLocaleString()}</Text>
            </View>
          ) : null}
          {returnRecord.sellerDisputedCondition ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Condition Disputed</Text>
              <Text style={[styles.detailValue, {color: Colors.danger}]}>Yes — Item Condition Disputed</Text>
            </View>
          ) : null}
        </View>
      )}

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
              <Icons.Transactions size={36} color={Colors.dark.textMuted} />
              <Text style={styles.receiptEmptyText}>Receipt not yet available</Text>
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  headerCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.md},
  ref: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  amount: {fontSize: 36, fontWeight: '700', color: Colors.dark.text, marginBottom: Spacing.sm},
  currency: {fontSize: FontSize.xl, fontWeight: '500', color: Colors.dark.textSecondary},
  desc: {color: Colors.dark.textSecondary, fontSize: FontSize.md},
  descWrap: {marginBottom: 4},
  descCategory: {fontSize: 11, color: Colors.dark.textMuted, marginBottom: 2},
  notFound: {color: Colors.dark.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  detailCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.dark.text, marginBottom: Spacing.md},
  detailRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.sm},
  detailLabel: {fontSize: FontSize.sm, color: Colors.dark.textMuted},
  detailValue: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.dark.text},
  trustSection: {flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg},
  trustBadge: {fontSize: FontSize.xs, color: Colors.accent, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: Colors.accentLight, borderRadius: Radius.sm, overflow: 'hidden'},
  actions: {gap: Spacing.md, marginBottom: Spacing.lg},
  input: {backgroundColor: Colors.dark.bgSecondary, borderWidth: 1.5, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md},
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
  progressCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  progressHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  progressLabel: {fontSize: FontSize.sm, color: Colors.dark.textSecondary},
  progressPct: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.text},
  progressBar: {height: 6, backgroundColor: Colors.dark.bgSecondary, borderRadius: 3, overflow: 'hidden'},
  progressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 3},
  progressLabels: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  progressEnd: {fontSize: 11, color: Colors.dark.textMuted},
  timelineCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  timelineItem: {flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.sm},
  timelineDot: {width: 12, height: 12, borderRadius: 6, marginTop: 4},
  timelineContent: {flex: 1},
  timelineStatus: {fontWeight: '600', fontSize: FontSize.md, color: Colors.dark.text},
  timelineDate: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 2},
  timelineNotes: {fontSize: FontSize.xs, color: Colors.dark.textSecondary, marginTop: 2},

  // Dispatch form styles
  dispatchForm: {
    backgroundColor: Colors.dark.bgSecondary,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  dispatchTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.dark.text,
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
    borderColor: Colors.dark.border,
    backgroundColor: Colors.dark.bgSecondary,
  },
  dispatchTypeActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  dispatchTypeText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.dark.textSecondary,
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
    borderColor: Colors.dark.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.bgSecondary,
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
    color: Colors.dark.textSecondary,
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
    borderColor: Colors.dark.border,
    padding: Spacing.lg,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  btnOutlineText: {
    color: Colors.dark.textMuted,
    fontWeight: '600',
    fontSize: FontSize.xl,
  },
  btnWarning: {
    backgroundColor: Colors.warning,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  btnWarningText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: FontSize.xl,
  },

  // Receipt styles
  receiptCard: {
    backgroundColor: Colors.dark.bgSecondary,
    borderWidth: 1,
    borderColor: Colors.dark.border,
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
    color: Colors.dark.text,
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
    color: Colors.dark.textMuted,
  },
  receiptRefValue: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.accent,
    fontFamily: 'monospace',
  },
  receiptDivider: {
    height: 1,
    backgroundColor: Colors.dark.border,
    marginVertical: Spacing.md,
  },
  receiptAmountRow: {
    alignItems: 'center',
    marginVertical: Spacing.sm,
  },
  receiptAmountLabel: {
    fontSize: FontSize.xs,
    color: Colors.dark.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  receiptAmount: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.dark.text,
    letterSpacing: -0.5,
  },
  receiptCurrency: {
    fontSize: FontSize.lg,
    fontWeight: '500',
    color: Colors.dark.textSecondary,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  receiptLabel: {
    fontSize: FontSize.sm,
    color: Colors.dark.textMuted,
  },
  receiptValue: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    color: Colors.dark.text,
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
    color: Colors.dark.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  receiptEmpty: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
  },

  receiptEmptyText: {
    fontSize: FontSize.sm,
    color: Colors.dark.textMuted,
  },

  // Mock Actions styles
  mockToggle: {
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  mockToggleText: {
    fontSize: FontSize.sm,
    color: Colors.dark.textMuted,
    fontWeight: '600',
  },
  mockSection: {
    backgroundColor: 'rgba(167,139,250,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.2)',
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  mockRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  mockBtn: {
    backgroundColor: Colors.escrow,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    minWidth: 100,
  },
  mockBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: FontSize.md,
    fontFamily: 'monospace',
  },
  mockHint: {
    fontSize: FontSize.xs,
    color: Colors.dark.textMuted,
    marginTop: Spacing.sm,
    fontStyle: 'italic',
  },
});
