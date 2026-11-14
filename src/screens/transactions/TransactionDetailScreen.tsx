import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Animated, AccessibilityInfo, Modal} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {
  TransactionDetail, TransactionEvent, PaymentReceiptResult, SubmitDispatchRequest,
  DeliveryRecordDetailResult, ReturnRecordResult, SubmitReturnDispatchRequest,
} from '../../types';
import {Icons} from '../../icons';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import DeadlineTimer from '../../components/DeadlineTimer';
import PasswordInput from '../../components/PasswordInput';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import {parseDescription, progressFor, sameUser, isRefundedTxn, sellerPayout} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';
import {useNotice} from '../../context/NoticeContext';
import {useMockCapability} from '../../hooks/useMockCapability';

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
      'Delivered': 'Delivery confirmed! Inspection countdown started — buyer or seller can release funds',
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
  // Defensive: a missing route/params must never crash the screen (would
  // blank the whole app) — show the not-found state instead.
  const {id, focusAction} = route?.params ?? ({} as any);
  const {user} = useAuth();
  const notice = useNotice();
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [settlementRef, setSettlementRef] = useState('');
  const [releasePassword, setReleasePassword] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputePassword, setDisputePassword] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  // True once the buyer/seller taps Cancel — while a cancellation is being processed the
  // dispute action must be inert (a cancelled transaction can never be disputed).
  const [cancelRequested, setCancelRequested] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceiptResult | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const mountedRef = useRef(true);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const scrollViewRef = useRef<ScrollView>(null);
  const [inspectionSectionY, setInspectionSectionY] = useState(0);

  // ── Dispatch form state ────────────────────────────────────────────
  const [showDispatchForm, setShowDispatchForm] = useState(false);
  const [dispatchType, setDispatchType] = useState('InformalRider');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [pickupStation, setPickupStation] = useState('');
  const [pickupStationAddress, setPickupStationAddress] = useState('');
  const [courierName, setCourierName] = useState('');
  const [courierDropOff, setCourierDropOff] = useState('');
  const [courierTrackingCode, setCourierTrackingCode] = useState('');
  const [courierDeliveryType, setCourierDeliveryType] = useState<'Pickup' | 'DoorDelivery'>('Pickup');
  const [handoffPhotoUrl, setHandoffPhotoUrl] = useState('');
  const [informalAck, setInformalAck] = useState(false);
  const [highValueInformalConfirmed, setHighValueInformalConfirmed] = useState(false);
  const isHighValue = (detail?.amount || 0) > 500000;
  const isInformalOrBus = dispatchType === 'InformalRider' || dispatchType === 'BusPark';
  const isFormalDispatchSelected = dispatchType === 'FormalCourier';

  // ── Post-delivery inspection photo state ──────────────────────────
  const [beforeOpeningPhotoUrl, setBeforeOpeningPhotoUrl] = useState('');
  const [afterOpeningPhotoUrl, setAfterOpeningPhotoUrl] = useState('');
  const [inspectionNoticeDismissed, setInspectionNoticeDismissed] = useState(false);

  // ── Delivery & Return records ──────────────────────────────────────
  const [deliveryRecord, setDeliveryRecord] = useState<DeliveryRecordDetailResult | null>(null);
  const [returnRecord, setReturnRecord] = useState<ReturnRecordResult | null>(null);

  // ── PIN confirmation state ─────────────────────────────────────────
  const [, setShowPinForm] = useState(false);
  const [deliveryPin, setDeliveryPin] = useState('');

  // ── Dispatch Code entry state ──────────────────────────────────────
  const [showDispatchCodeForm, setShowDispatchCodeForm] = useState(false);
  const [dispatchCodeDigits, setDispatchCodeDigits] = useState('');
  const [dispatchCallSid, setDispatchCallSid] = useState('');
  const [callPlacing, setCallPlacing] = useState(false);

  // ── Resend cooldown state ──────────────────────────────────────────
  const [resendCooldownUntil, setResendCooldownUntil] = useState<number>(0);
  const RESEND_COOLDOWN_MS = 60_000; // 60 seconds

  // ── Return dispatch form state ────────────────────────────────────
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [retRiderName, setRetRiderName] = useState('');
  const [retRiderPhone, setRetRiderPhone] = useState('');
  const [retStation, setRetStation] = useState('');
  const [retPhotoUrl, setRetPhotoUrl] = useState('');

  // ── Return PIN state ─────────────────────────────────────────────
  const [showReturnPinForm, setShowReturnPinForm] = useState(false);
  const [returnPin, setReturnPin] = useState('');

  // ── Dispatch Code card pulse animation ────────────────────────────
  const pulseAnim = useRef(new Animated.Value(0.3)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (!cancelled) setReduceMotion(v); });
    return () => { cancelled = true; };
  }, []);

  const pulseShouldRun = showDispatchCodeForm
    || deliveryRecord?.status === 'DispatchPinIssued'
    || deliveryRecord?.status === 'DispatchCallInProgress';
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {toValue: 1, duration: 1200, useNativeDriver: false}),
        Animated.timing(pulseAnim, {toValue: 0.3, duration: 1200, useNativeDriver: false}),
      ]),
    );
    if (pulseShouldRun) {
      loop.start();
    }
    return () => { loop.stop(); pulseAnim.setValue(0.3); };
  }, [pulseShouldRun, reduceMotion, pulseAnim]);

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
          if (del?.beforeOpeningPhotoUrl) setBeforeOpeningPhotoUrl(del.beforeOpeningPhotoUrl);
          if (del?.afterOpeningPhotoUrl) setAfterOpeningPhotoUrl(del.afterOpeningPhotoUrl);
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

  // Party comparison must be case-insensitive (sameUser, shared with
  // DashboardScreen): the same GUID can arrive in different casing from the
  // login/JWT vs the transaction DTO, and a strict === would silently mark the
  // seller as a stranger (breaking role-gated buttons and the dashboard CTA
  // auto-open of the dispatch form).
  const isSeller = sameUser(detail?.sellerId, user?.userId);
  const isBuyerView = sameUser(detail?.buyerId, user?.userId);
  const isRefunded = isRefundedTxn(detail);
  const refundFailed = isRefunded && !!detail?.payoutFailedReason;
  const refundTitle = refundFailed
    ? 'Refund failed'
    : (isBuyerView ? 'Refunded to your bank account' : 'Refunded to the buyer');
  const refundBody = refundFailed
    ? (isBuyerView
        ? "We could not complete your refund to your registered bank account. Please contact support."
        : "The buyer's refund could not be completed.")
    : (isBuyerView
        ? (detail?.payoutSettledAt
            ? 'Your refund has been paid out to your registered bank account.'
            : 'Your refund is being returned to your registered bank account.')
        : 'The buyer has been refunded for this transaction.');

  // Track whether we've already logged the warning for each screen to avoid duplicate calls
  const warningLoggedRef = React.useRef({dispatch: false, delivery: false});

  // Log anti-phishing warning display when dispatch code card is shown (seller)
  React.useEffect(() => {
    if (isSeller && deliveryRecord && 
        (deliveryRecord.status === 'DispatchPinIssued' || deliveryRecord.status === 'DispatchCallInProgress') &&
        !warningLoggedRef.current.dispatch) {
      warningLoggedRef.current.dispatch = true;
      escrowApi.logWarningDisplayed(id, 'dispatch').catch(() => {
        // Fire-and-forget: silently ignore failures (network errors, etc.)
        warningLoggedRef.current.dispatch = false; // Allow retry on next render
      });
    }
    // Reset when the screen is no longer shown
    if (!(deliveryRecord && 
          (deliveryRecord.status === 'DispatchPinIssued' || deliveryRecord.status === 'DispatchCallInProgress'))) {
      warningLoggedRef.current.dispatch = false;
    }
  }, [isSeller, deliveryRecord, id]);

  // Log anti-phishing warning display when delivery code card is shown (buyer)
  React.useEffect(() => {
    if (isBuyerView && deliveryRecord && deliveryRecord.status === 'RiderArrived' &&
        !warningLoggedRef.current.delivery) {
      warningLoggedRef.current.delivery = true;
      escrowApi.logWarningDisplayed(id, 'delivery').catch(() => {
        // Fire-and-forget: silently ignore failures (network errors, etc.)
        warningLoggedRef.current.delivery = false; // Allow retry on next render
      });
    }
    // Reset when the screen is no longer shown
    if (!(deliveryRecord && deliveryRecord.status === 'RiderArrived')) {
      warningLoggedRef.current.delivery = false;
    }
  }, [isBuyerView, deliveryRecord, id]);

  // Dashboard row CTA focus: open the matching action form ONCE per screen
  // mount (e.g., 'dispatch' opens the seller dispatch form, 'confirm' opens
  // the buyer delivery-PIN form). Non-form actions (fund/release/dispute)
  // already render their buttons inline — no auto-trigger needed.
  const focusAppliedRef = useRef<string | null>(null);

  const handleOpenDispatchForm = React.useCallback(() => {
    setError('');
    setDispatchType('InformalRider');
    setRiderName('');
    setRiderPhone('');
    setPickupStation('');
    setPickupStationAddress('');
    setCourierName('');
    setCourierDropOff('');
    setCourierTrackingCode('');
    setCourierDeliveryType('Pickup');
    setHandoffPhotoUrl('');
    setInformalAck(false);
    setHighValueInformalConfirmed(false);
    setShowDispatchForm(true);
  }, []);

  useEffect(() => {
    if (!detail || !focusAction) return;
    const key = `${focusAction}:${detail.id}`;
    if (focusAppliedRef.current === key) return;

    // Capability flags are backend-derived; fall back to the status they map
    // from (Funded => canDispatch, InProgress => buyer confirm) so a stale
    // bundle/backend that omits the flag still opens the form. The backend
    // remains the authority on submit (StartDeliveryAsync re-validates).
    const canDispatch = detail.canDispatch || detail.status === 'Funded';
    if (focusAction === 'dispatch' && canDispatch && isSeller) {
      // Mint the code before revealing the form, not on submit.
      handleOpenDispatchForm();
      focusAppliedRef.current = key;
    } else if (focusAction === 'confirm' && detail.status === 'InProgress' && isBuyerView) {
      // The delivery-code form only opens once the rider-arrival call has announced the
      // buyer's code (RiderArrived). Before that, the buyer's action is "Rider Arrived".
      if (deliveryRecord?.status === 'RiderArrived') {
        setShowPinForm(true);
        focusAppliedRef.current = key;
      }
    }
  }, [detail, focusAction, isSeller, isBuyerView, deliveryRecord, handleOpenDispatchForm, setShowPinForm]);

  const handleAction = async (action: () => Promise<void>, msg: string, clear?: () => void) => {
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
    finally {
      if (mountedRef.current) {
        clear?.();
        setBusy(false);
      }
    }
  };

  const handleSubmitDispatch = async () => {
    if (!handoffPhotoUrl.trim()) {
      setError('Handover photo is required for every dispatch type');
      return;
    }

    if (isFormalDispatchSelected) {
      if (!courierName.trim() || !courierDropOff.trim() || !courierTrackingCode.trim()) {
        setError('Courier service name, drop-off location, and tracking number are required');
        return;
      }
      setBusy(true); setError(''); setSuccess('');
      try {
        const req: SubmitDispatchRequest = {
          dispatchType,
          pickupStationName: courierDropOff.trim(),
          formalCourierName: courierName.trim(),
          formalCourierTrackingCode: courierTrackingCode.trim(),
          formalCourierDeliveryType: courierDeliveryType,
          formalCourierDropOffLocation: courierDropOff.trim(),
          handoffPhotoUrl: handoffPhotoUrl.trim(),
          informalAcknowledged: true,
        };
        await escrowApi.submitDispatch(id, req);
        setSuccess('Item marked as Dispatched via formal courier!');
        setShowDispatchForm(false);
        setCourierName(''); setCourierDropOff(''); setCourierTrackingCode(''); setHandoffPhotoUrl('');
        const [d, del] = await Promise.all([escrowApi.getDetail(id), escrowApi.getDeliveryRecord(id)]);
        if (mountedRef.current) {
          setDetail(d);
          setDeliveryRecord(del ?? null);
        }
      } catch (e: any) {
        setError(e?.response?.data?.error || e?.message || 'Dispatch failed');
      }
      setBusy(false);
      return;
    }

    if (isHighValue && !highValueInformalConfirmed) {
      setError('Please choose Continue or Switch on the high-value courier advisory first.');
      return;
    }
    if (!riderName.trim() || !riderPhone.trim()) {
      setError('Rider / driver name and phone number are required');
      return;
    }
    if (!pickupStation.trim()) {
      setError('Pickup Station or Park is required');
      return;
    }
    if (!informalAck) {
      setError('Please read and confirm the informal dispatch warning before submitting.');
      return;
    }

    setBusy(true); setError(''); setSuccess('');
    try {
      const req: SubmitDispatchRequest = {
        dispatchType,
        riderOrBusName: riderName.trim(),
        riderOrBusPhone: riderPhone.trim(),
        pickupStationName: pickupStation.trim(),
        pickupStationAddress: pickupStationAddress.trim() || undefined,
        handoffPhotoUrl: handoffPhotoUrl.trim(),
        informalAcknowledged: informalAck,
      };

      await escrowApi.submitDispatch(id, req);
      setSuccess('Dispatch details saved. Calling rider/driver with your 6-digit dispatch code...');
      setShowDispatchForm(false);
      setRiderName(''); setRiderPhone(''); setPickupStation(''); setPickupStationAddress('');
      setHandoffPhotoUrl(''); setInformalAck(false); setHighValueInformalConfirmed(false);

      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);

      setCallPlacing(true);
      setShowDispatchCodeForm(true);
      try {
        const callRes = await escrowApi.triggerDispatchCall(id);
        if (callRes?.callSid && mountedRef.current) setDispatchCallSid(callRes.callSid);
        const del = await escrowApi.getDeliveryRecord(id);
        if (mountedRef.current) setDeliveryRecord(del);
        setSuccess('Outbound call placed! Ask the rider/driver to read out the 6-digit dispatch code.');
      } catch {
        setSuccess('Dispatch saved. Tap "Re-send dispatch call" to call the rider.');
      }
      setCallPlacing(false);
    }
    catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Dispatch failed'); }
    setBusy(false);
  };

  // ── IVR Actions ──────────────────────────────────────────────────
  const handleTriggerDispatchCall = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      const res = await escrowApi.triggerDispatchCall(id);
      if (res?.callSid && mountedRef.current) setDispatchCallSid(res.callSid);
      setSuccess('Dispatch call connected!');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Call failed'); }
    setBusy(false);
  };

  // Re-send dispatch call to rider (rider missed the first call)
  const handleResendDispatchCall = async () => {
    const now = Date.now();
    if (now < resendCooldownUntil) {
      const remaining = Math.ceil((resendCooldownUntil - now) / 1000);
      setError(`Please wait ${remaining}s before re-sending the call.`);
      return;
    }
    setCallPlacing(true); setError(''); setSuccess('');
    setResendCooldownUntil(now + RESEND_COOLDOWN_MS);
    try {
      const res = await escrowApi.triggerDispatchCall(id);
      if (res?.callSid && mountedRef.current) setDispatchCallSid(res.callSid);
      setSuccess('Rider called again with the dispatch code.');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Re-call failed'); }
    setCallPlacing(false);
  };

  const handleStillWaiting = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.stillWaiting(id);
      setSuccess('Still waiting ping sent. Overdue timer extended.');
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Ping failed'); }
    setBusy(false);
  };

  // ── Rider Arrived (buyer confirms proximity warning before outbound call) ──
  const handleRiderIsHere = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.riderIsHere(id);
      setSuccess('Outbound call placed to the rider with your 6-digit delivery code. Enter it once the package is in hand.');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Acknowledge failed'); }
    setBusy(false);
  };

  const confirmRiderArrived = () => {
    notice.confirm({
      title: 'Confirm Rider Arrival',
      message: 'Do not proceed if you are not standing next to the rider and NEVER enter the delivery code without package in hand',
      cancelLabel: 'Cancel',
      confirmLabel: 'Proceed',
      onConfirm: handleRiderIsHere,
    });
  };

  const handleSaveInspectionPhotos = async (agreedOnly = false) => {
    if (!agreedOnly && !beforeOpeningPhotoUrl.trim() && !afterOpeningPhotoUrl.trim()) {
      setError('Please capture or provide at least one inspection photo');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      const updated = await escrowApi.submitInspectionPhotos(id, agreedOnly ? {agreed: true} : {
        beforeOpeningPhotoUrl: beforeOpeningPhotoUrl.trim() || undefined,
        afterOpeningPhotoUrl: afterOpeningPhotoUrl.trim() || undefined,
        agreed: true,
      });
      if (mountedRef.current) {
        setDeliveryRecord(updated);
        if (agreedOnly) setInspectionNoticeDismissed(true);
        setSuccess(agreedOnly ? 'Inspection notice acknowledged.' : 'Inspection photos saved!');
      }
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Could not save inspection photos');
    }
    setBusy(false);
  };

  // ── Cancel (guards dispute: a cancelled transaction can never be disputed) ──
  const handleCancel = async (reason: string) => {
    setCancelRequested(true);
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.cancel(id, {reason});
      setSuccess('Cancelled!');
      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);
    } catch (e: any) {
      if (mountedRef.current) setError(e?.response?.data?.error || e?.message || 'Cancel failed');
      setCancelRequested(false); // allow retry
    }
    setBusy(false);
  };

  // Confirm dialog BEFORE the irreversible cancel is sent — prevents accidental
  // taps from killing a live escrow. Cancellation is terminal for the money-state
  // (funded cancels start a refund payout), so the extra step is warranted.
  const confirmCancel = (reason: string) => {
    if (!reason.trim()) return;
    notice.confirm({
      title: 'Cancel transaction?',
      message: 'This cannot be undone.' + (reason.trim() ? `\n\nReason: "${reason.trim()}"` : ''),
      confirmLabel: 'Cancel transaction',
      cancelLabel: 'Keep transaction',
      onConfirm: () => handleCancel(reason),
    });
  };

  // ── Nudge the rider to call the handoff number ──────────────────
  // Under the inbound handoff (DEC-6) the platform never calls the rider, so there is no
  // re-send to perform. This just refreshes the record and points the buyer at the number
  // the rider needs to dial; their copy of the code comes from that call, not from us.
  const handleReAnnounceRiderCode = async () => {
    const now = Date.now();
    if (now < resendCooldownUntil) {
      const remaining = Math.ceil((resendCooldownUntil - now) / 1000);
      setError(`Please wait ${remaining}s before re-sending the call.`);
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    setResendCooldownUntil(now + RESEND_COOLDOWN_MS);
    try {
      await escrowApi.riderIsHere(id);
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
      setSuccess('Rider called again with your 6-digit delivery code.');
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Could not trigger call'); }
    setBusy(false);
  };

  // ── IVR Outcome Messages ──────────────────────────────────────────
  // Returns the appropriate message for the latest dispatch call outcome.
  const getIvrOutcomeMessage = (outcome?: string): string | null => {
    if (!outcome) return null;
    switch (outcome) {
      case 'NoAnswer':
        return 'Rider unreachable — retry or contact support';
      case 'Dropped':
        return 'Call dropped — call back within 5 minutes to retry, your entry was not recorded';
      case 'Timeout':
        return 'Call timed out — retry or contact support';
      case 'Mismatch':
        return 'Code mismatch — the code entered did not match. A new code reissue is required — contact support';
      default:
        return null;
    }
  };

  // ── Resend Cooldown Helper ────────────────────────────────────────
  const getResendCooldownRemaining = (): number => {
    const remaining = resendCooldownUntil - Date.now();
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  };

  // ── Delivery Code Verification (two-step, step 1) ───────────────
  // Accepts BOTH the legacy 6-digit PIN and the 6-digit rider-announced delivery
  // code (backend TryConfirmDelivery matches either). Verifying moves the delivery
  // to DeliveryConfirmed — the escrow is NOT released until the buyer then taps
  // "Package Received" (handleConfirmDeliveryByPin).
  const handleVerifyDeliveryCode = async () => {
    if (!deliveryPin || !/^[0-9]{6}$/.test(deliveryPin)) {
      setError('Please enter the 6-digit delivery code');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      const res = await escrowApi.verifyDeliveryCode(id, deliveryPin);
      if (res?.isMatch) {
        setSuccess('Delivery confirmed! Inspection countdown has started.');
        setDeliveryPin('');
        const [t, d] = await Promise.all([escrowApi.getDetail(id), escrowApi.getDeliveryRecord(id)]);
        if (mountedRef.current) {
          setDetail(t);
          setDeliveryRecord(d ?? null);
        }
      } else {
        setError(res?.message || 'Invalid code.');
        const d = await escrowApi.getDeliveryRecord(id);
        if (mountedRef.current) setDeliveryRecord(d);
      }
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Verification failed'); }
    setBusy(false);
  };

  // ── Package Received (two-step, step 2) ─────────────────────────
  // The code was already verified (delivery → DeliveryConfirmed); this completes the
  // handoff and releases the escrow. No code is needed — the button only appears
  // after a successful verification.
  const handleConfirmDeliveryByPin = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.confirmDeliveryByPin(id, '');
      setSuccess('Delivery confirmed!');
      const d = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(d);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Confirmation failed'); }
    setBusy(false);
  };

  // ── Dispatch Confirmation (two-step, step 2) ────────────────────
  // The dispatch code was verified via mockEnterDtmf (delivery → DispatchConfirmed);
  // this completes the dispatch and moves the item to InTransit.
  const handleConfirmDispatch = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      await escrowApi.confirmDispatch(id);
      setSuccess('Dispatched! Item is now in transit.');
      const d = await escrowApi.getDeliveryRecord(id);
      if (mountedRef.current) setDeliveryRecord(d);
      const t = await escrowApi.getDetail(id);
      if (mountedRef.current) setDetail(t);
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Dispatch failed'); }
    setBusy(false);
  };

  // ── Dispatch Code Entry (mock DTMF) ─────────────────────────────
  const handleVerifyDispatchCode = async () => {
    if (!dispatchCodeDigits || dispatchCodeDigits.length !== 6 || !/^[0-9]{6}$/.test(dispatchCodeDigits)) {
      setError('Please enter the 6-digit dispatch code');
      return;
    }
    setBusy(true); setError(''); setSuccess('');
    try {
      const res = await escrowApi.verifyDispatchCode(id, dispatchCodeDigits);
      if (res?.isMatch) {
        setSuccess('Dispatch verified! Item status updated to Dispatched.');
        setShowDispatchCodeForm(false);
        setDispatchCodeDigits('');
        setDispatchCallSid('');
        const [t, del] = await Promise.all([escrowApi.getDetail(id), escrowApi.getDeliveryRecord(id)]);
        if (mountedRef.current) {
          setDetail(t);
          setDeliveryRecord(del ?? null);
        }
      } else {
        setError(res?.message || 'Invalid dispatch code.');
      }
    } catch (e: any) { setError(e?.response?.data?.error || e?.message || 'Code verification failed'); }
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
  // Three conditions, all required: the server advertises mock capability, this is a
  // development build, and the transaction is not an archived refund. Previously the
  // only gate was `!isRefunded`, so a production user was offered one-click controls
  // that move real escrow state — M-Dispatch skips the dispatch form entirely and
  // M-Confirm completes delivery with no IVR verification (DD-01).
  const [showMockActions, setShowMockActions] = useState(false);
  const mockEnabled = useMockCapability();
  const mockActionsVisible = __DEV__ && mockEnabled && !isRefunded;

  const handleMockFund = async () => {
    if (!mockActionsVisible) return;
    handleAction(() => escrowApi.mockFund(id), 'Mock fund complete!');
  };

  const handleMockDispatch = async () => {
    if (!mockActionsVisible) return;
    handleAction(() => escrowApi.mockDispatch(id), 'Mock dispatch complete!');
  };

  const handleMockConfirmDelivery = async () => {
    if (!mockActionsVisible) return;
    handleAction(() => escrowApi.mockConfirmDelivery(id), 'Mock delivery confirmed!');
  };

  const handleMockRelease = async () => {
    if (!mockActionsVisible) return;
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

  const progress = progressFor(detail.displayStatus || detail.status);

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
    // A refunded transaction may arrive in an internal payout state
    // (PayoutInitiated/Settled/Failed); the headline displayStatus still reads
    // "Refunded", so the timeline must treat it as the terminal refunded state.
    // Once cancelled/refunded the flow is over: the terminal marker renders GRAY
    // (red is reserved for an actually disputed transaction).
    let effStatus = txn.displayStatus || txn.status;
    // "Dispatched" is the headline displayStatus for any funded/in-progress
    // transaction with an active delivery record (backend ComputeDisplayStatus).
    // It is NOT a stage key in statusOrder — without this normalization the
    // stage index resolves to -1 and the ENTIRE chain renders gray (no green
    // completed dots, no gold/yellow active dot). Map it to the InProgress
    // (Dispatched) stage so the lifecycle colors come back.
    if (effStatus === 'Dispatched') effStatus = 'InProgress';
    const currentIdx = statusOrder.indexOf(effStatus);
    // UnderReview is the post-dispute admin-review pause (money held, flow frozen)
    // — like Disputed it is NOT in statusOrder, so it must render a terminal-style
    // marker rather than an empty all-gray chain. Amber (warning) reads as "paused
    // awaiting admin" (red stays reserved for an actually disputed transaction).
    const isTerminal = effStatus === 'Cancelled' || effStatus === 'Refunded' || effStatus === 'Disputed' || effStatus === 'UnderReview';
    const terminalColor = effStatus === 'Disputed' ? Colors.danger : effStatus === 'UnderReview' ? Colors.warning : colors.textMuted;

    return (
      <View style={styles.Position}>
        <View style={styles.stageSpine} />

        {stageDefs.map((s, i) => {
          const isCompleted = i < currentIdx;
          const isActive = i === currentIdx && currentIdx >= 0 && !isTerminal;

          if (isTerminal && i > currentIdx) return null;

          const dotColor = isCompleted ? Colors.success : isActive ? Colors.warning : colors.textMuted;
          const dotBg = isCompleted ? Colors.success : isActive ? Colors.warning : colors.surface;
          const titleColor = isCompleted ? Colors.success : isActive ? Colors.warning : colors.textMuted;
          const dotSize = isActive ? 14 : 12;
          const dotRadius = dotSize / 2;
          const eventTime = getEventTime(s.key, txn);

          return (
            <View key={s.key} style={styles.PaddingBottom}>
              <View style={[
                styles.stageDot,
                {width: dotSize, height: dotSize, borderRadius: dotRadius, backgroundColor: dotBg, borderColor: dotColor},
                ...(isActive ? [styles.stageDotActiveShadow] : []),
              ]}>
                {isCompleted ? <View style={styles.Width} /> : null}
              </View>
              <View style={styles.PaddingLeft}>
                <Text style={[styles.stageTitle, {color: titleColor}]}>{s.label}</Text>
                {eventTime ? <Text style={styles.stageTime}>{eventTime}</Text> : null}
                {getStageDesc(s.key, isCompleted, isActive) ? (
                  <Text style={styles.stageDesc}>
                    {getStageDesc(s.key, isCompleted, isActive)}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}

        {isTerminal ? (
          <View style={styles.PaddingBottom2}>
            <View style={[styles.stageDotTerminal, {backgroundColor: terminalColor, borderColor: terminalColor}]}>
              <View style={styles.Width2} />
            </View>
            <View style={styles.PaddingLeft2}>
              <Text style={[styles.stageTitle, {color: terminalColor}]}>
                {effStatus === 'Disputed' ? 'Disputed' : effStatus === 'UnderReview' ? 'Under Review' : effStatus}
              </Text>
              <Text style={styles.stageDescTerminal}>
                {effStatus === 'Disputed' ? 'A dispute has been opened' : effStatus === 'UnderReview' ? 'Dispute under admin review — funds remain held' : 'Transaction ' + effStatus.toLowerCase()}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  const inspectionDays = Math.max(1, detail?.timelineDays || 1);
  const deliveredMs = detail?.deliveredAt ? new Date(detail.deliveredAt).getTime() : 0;
  const inspectionDeadlineMs = deliveredMs ? deliveredMs + inspectionDays * 86400 * 1000 : 0;
  const withinInspectionGrace = detail?.status === 'Disputed' || (detail?.status === 'Delivered' && (!inspectionDeadlineMs || Date.now() <= inspectionDeadlineMs));
  const showInspectionNotice = detail?.status === 'Delivered' && isBuyerView && !!deliveryRecord && !deliveryRecord.inspectionNoticeAgreed && !inspectionNoticeDismissed && !isRefunded;
  const canReleaseFunds = !isRefunded && (detail.canRelease || (detail.status === 'Delivered' && (isSeller || isBuyerView)));

  return (
    <>
    <ScrollView ref={scrollViewRef} style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>

      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <Text style={styles.ref}>{detail.reference || '-'}</Text>
          <StatusBadge status={detail.displayStatus || detail.status} />
        </View>
        <Text style={styles.amount}>{(isSeller ? sellerPayout(detail) : (detail.amount || 0)).toLocaleString()} <Text style={styles.currency}>{detail.currency || ''}</Text></Text>
        {detail.description && (() => {
          var p = parseDescription(detail.description);
          return (
            <View style={styles.descWrap}>
              {p.category ? <Text style={styles.descCategory}>{p.category}</Text> : null}
              <Text style={styles.desc}>{p.text}</Text>
            </View>
          );
        })()}
        <View style={styles.progressLine} accessibilityLabel={`Transaction progress ${progress}%`}>
          <View style={[styles.progressFill, {width: `${progress}%`}, progress >= 100 && {backgroundColor: Colors.success}]} />
        </View>
      </View>

      {/* Refund banner — funded-cancel refunds must tell the buyer their money is
          coming back (with the payout transfer reference for tracking), or flag it
          loudly when the refund payout failed. */}
      {isRefunded && (
        <View style={[styles.refundBanner, refundFailed && styles.refundBannerDanger]}>
          <View style={[styles.refundBannerIcon, refundFailed && styles.refundBannerIconDanger]}>
            <Icons.Shield size={16} color={refundFailed ? Colors.warning : Colors.success} />
          </View>
          <View style={styles.Flex}>
            <Text style={[styles.refundBannerTitle, {color: refundFailed ? Colors.warning : Colors.success}]}>
              {refundTitle}
            </Text>
            <Text style={styles.refundBannerText}>
              {refundBody}
            </Text>
            {detail.payoutTransferRef ? (
              <Text style={styles.refundBannerRef}>Ref: {detail.payoutTransferRef}</Text>
            ) : null}
            {refundFailed && detail.payoutFailedReason ? (
              <Text style={[styles.refundBannerText, {color: Colors.warning}]}>{detail.payoutFailedReason}</Text>
            ) : null}
            {detail.refundedAt ? (
              <Text style={styles.refundBannerText}>
                Refunded {new Date(detail.refundedAt).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}
              </Text>
            ) : null}
          </View>
        </View>
      )}

      {/* Deadline Timer — shown for active escrows */}
      {['Funded', 'InProgress', 'Delivered'].includes(detail.status) && (
        <DeadlineTimer
          deliveredAt={detail.deliveredAt}
          timelineDays={detail.timelineDays}
          createdAt={detail.createdAt}
          status={detail.status}
        />
      )}

      <View style={styles.detailCard} testID="transaction-details-card">
        <Text style={styles.sectionTitle}>Details & Delivery</Text>
        {[
          {l: 'Buyer', v: detail.buyerName || (detail.buyerId ? detail.buyerId.slice(0, 8) + '...' : '-')},
          {l: 'Seller', v: detail.sellerName || (detail.sellerId ? detail.sellerId.slice(0, 8) + '...' : '-')},
          {l: 'Created', v: detail.createdAt ? new Date(detail.createdAt).toLocaleString() : '-'},
          {l: 'Timeline', v: detail.timelineDays != null ? detail.timelineDays + ' days' : '-'},
          detail.fundedAt ? {l: 'Funded', v: new Date(detail.fundedAt).toLocaleString()} : null,
          detail.deliveredAt ? {l: 'Delivered', v: new Date(detail.deliveredAt).toLocaleString()} : null,
          detail.releasedAt ? {l: 'Released', v: new Date(detail.releasedAt).toLocaleString()} : null,
          detail.refundedAt ? {l: 'Refunded', v: new Date(detail.refundedAt).toLocaleString()} : null,
          detail.cancelledAt ? {l: 'Cancelled', v: new Date(detail.cancelledAt).toLocaleString()} : null,
          ...(detail.sellerTrustScore != null ? [{l: 'Seller Trust', v: detail.sellerTrustScore.toFixed(0)}] : []),
          ...(detail.buyerTrustScore != null ? [{l: 'Buyer Trust', v: detail.buyerTrustScore.toFixed(0)}] : []),
        ].filter(Boolean).map((r: any, i) => (
          <View key={i} style={styles.detailRow}>
            <Text style={styles.detailLabel}>{r.l}</Text>
            <Text style={styles.detailValue}>{r.v}</Text>
          </View>
        ))}
        {deliveryRecord && deliveryRecord!.status && deliveryRecord!.status !== 'AwaitingDispatch' && (
          <>
            <View style={styles.detailDivider} />
            <Text style={styles.subsectionTitle}>Delivery</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Dispatch Method</Text>
              <Text style={styles.detailValue}>
                {deliveryRecord!.dispatchType === 'InformalRider' ? 'Informal Courier — Dispatch Rider'
                  : deliveryRecord!.dispatchType === 'BusPark' ? 'Informal Courier — Bus Park'
                  : 'Formal Courier'}
              </Text>
            </View>
            {deliveryRecord!.riderOrBusName ? <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Rider / Driver</Text>
              <Text style={styles.detailValue}>{deliveryRecord!.riderOrBusName}{deliveryRecord!.riderOrBusPhone ? ` (${deliveryRecord!.riderOrBusPhone})` : ''}</Text>
            </View> : null}
            {deliveryRecord!.pickupStationName ? <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{deliveryRecord!.dispatchType === 'FormalCourier' ? 'Drop-off Location' : 'Pickup Station or Park'}</Text>
              <Text style={styles.detailValue}>{deliveryRecord!.pickupStationName}</Text>
            </View> : null}
            {deliveryRecord!.formalCourierName ? <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Courier</Text><Text style={styles.detailValue}>{deliveryRecord!.formalCourierName} {deliveryRecord!.formalCourierTrackingCode ? `(${deliveryRecord!.formalCourierTrackingCode})` : ''}</Text>
            </View> : null}
            {deliveryRecord!.formalCourierDeliveryType ? <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Delivery Type</Text>
              <Text style={styles.detailValue}>{deliveryRecord!.formalCourierDeliveryType === 'DoorDelivery' ? 'Door Delivery' : deliveryRecord!.formalCourierDeliveryType}</Text>
            </View> : null}
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Status</Text><StatusBadge status={deliveryRecord!.status} size="sm" /></View>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Dispatched</Text><Text style={styles.detailValue}>{new Date(deliveryRecord!.dispatchedAt!).toLocaleString()}</Text></View>
            {deliveryRecord!.confirmedAt ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Confirmed</Text><Text style={styles.detailValue}>{new Date(deliveryRecord!.confirmedAt!).toLocaleString()}</Text></View> : null}
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Waiting Pings</Text><Text style={styles.detailValue}>{deliveryRecord!.stillWaitingPingCount}</Text></View>
            {deliveryRecord!.handoffPhotoUrl ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Handover Photo</Text><Text style={[styles.detailValue, {color: Colors.accent}]}>{deliveryRecord!.handoffPhotoUrl}</Text></View> : null}
            {deliveryRecord!.beforeOpeningPhotoUrl ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Before Photo</Text><Text style={[styles.detailValue, {color: Colors.accent}]}>{deliveryRecord!.beforeOpeningPhotoUrl}</Text></View> : null}
            {deliveryRecord!.afterOpeningPhotoUrl ? <View style={styles.detailRow}><Text style={styles.detailLabel}>After Photo</Text><Text style={[styles.detailValue, {color: Colors.accent}]}>{deliveryRecord!.afterOpeningPhotoUrl}</Text></View> : null}
            {deliveryRecord!.status === 'DispatchLocked' && (
              <View style={styles.lockoutMessage}>
                <Text style={styles.lockoutTitle}>Dispatch Locked</Text>
                <Text>A new code reissue is required — contact support</Text>
              </View>
            )}
            {deliveryRecord!.status === 'DeliveryLocked' && (
              <View style={styles.lockoutMessage}>
                <Text style={styles.lockoutTitle}>Delivery Locked</Text>
                <Text>A new code reissue is required — contact support</Text>
              </View>
            )}
            {deliveryRecord!.status === 'DeliveryOverdue' && (
              <View style={styles.lockoutMessage}>
                <Text style={styles.lockoutTitle}>Delivery Overdue</Text>
                <Text>This delivery is overdue. You can raise a dispute to resolve this.</Text>
              </View>
            )}
          </>
        )}
        <View style={styles.detailDivider} />

        {/* ── Dispatch Code Card (seller, after dispatch submitted) ───────── */}
        {isSeller && deliveryRecord && (deliveryRecord!.status === 'DispatchPinIssued' || deliveryRecord!.status === 'DispatchCallInProgress' || showDispatchCodeForm) && (
          <Animated.View style={[styles.dispatchCodeCard, {borderColor: pulseAnim.interpolate({inputRange: [0.3, 1], outputRange: [Colors.accent + '44', Colors.accent]})}]}>
            <Text style={styles.dispatchCodeTitle}>Dispatch Code</Text>
            {callPlacing ? (
              <View style={styles.callPlacingRow}>
                <ActivityIndicator color={Colors.accent} size="small" />
                <Text style={styles.callPlacingText}>Calling rider with dispatch code...</Text>
              </View>
            ) : (
              <>
                <Text style={styles.dispatchCodeHint}>
                  PayGuard has called the rider/driver with the first 6 digits of the split code. Ask them to read it to you and enter it below to mark this item as Dispatched.
                </Text>
                <Text style={styles.dispatchCodeAssurance}>
                  PayGuard never displays the code on screen. Once verified, both seller and buyer profiles update to Dispatched.
                </Text>
                {getIvrOutcomeMessage(deliveryRecord!.latestDispatchCallOutcome) && (
                  <Text style={styles.ivrOutcomeMessage}>
                    {getIvrOutcomeMessage(deliveryRecord!.latestDispatchCallOutcome)}
                  </Text>
                )}
              </>
            )}
            <TextInput
              style={[styles.input, styles.otpInput]}
              value={dispatchCodeDigits}
              onChangeText={setDispatchCodeDigits}
              placeholder="000000"
              maxLength={6}
              keyboardType="number-pad"
              placeholderTextColor={colors.textMuted}
              editable={!callPlacing}
            />
            <View style={styles.dispatchActions}>
              <TouchableOpacity
                style={(busy || callPlacing || dispatchCodeDigits.length !== 6) ? styles.btnPrimaryDisabled : styles.btnPrimary}
                onPress={handleVerifyDispatchCode}
                disabled={busy || callPlacing || dispatchCodeDigits.length !== 6}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Verify code</Text>}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnOutline}
                onPress={() => { setShowDispatchCodeForm(false); setDispatchCodeDigits(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.resendCallBtn}
              onPress={handleResendDispatchCall}
              disabled={callPlacing || busy || getResendCooldownRemaining() > 0}>
              {callPlacing ? (
                <ActivityIndicator color={Colors.accent} size="small" />
              ) : getResendCooldownRemaining() > 0 ? (
                <Text style={styles.resendCallBtnText}>Re-send in {getResendCooldownRemaining()}s</Text>
              ) : (
                <Text style={styles.resendCallBtnText}>Re-send dispatch call to rider</Text>
              )}
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── Delivery Code Card (buyer, rider arrived) ──────────────────── */}
        {isBuyerView && deliveryRecord && deliveryRecord!.status === 'RiderArrived' && (
          <Animated.View style={[styles.dispatchCodeCard, {borderColor: pulseAnim.interpolate({inputRange: [0.3, 1], outputRange: [Colors.accent + '44', Colors.accent]})}]}>
            <Text style={[styles.dispatchCodeTitle, {color: Colors.success}]}>Delivery Code</Text>
            <Text style={styles.dispatchCodeHint}>
              PayGuard has called the rider/driver with the 2nd half (6 digits) of the split verification code.
              Ask them to read it out to you once the package is in your hand.
            </Text>
            <Text style={styles.antiPhishingWarning}>
              NEVER enter the delivery code without package in hand.{'\n'}Do not let the rider leave until you've given them this code.
            </Text>
            {getIvrOutcomeMessage(deliveryRecord!.latestDispatchCallOutcome) && (
              <Text style={styles.ivrOutcomeMessage}>
                {getIvrOutcomeMessage(deliveryRecord!.latestDispatchCallOutcome)}
              </Text>
            )}
            <TextInput
              style={[styles.input, styles.otpInput]}
              value={deliveryPin}
              onChangeText={setDeliveryPin}
              placeholder="000000"
              maxLength={6}
              keyboardType="number-pad"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.dispatchActions}>
              <TouchableOpacity
                style={(busy || deliveryPin.length !== 6) ? styles.btnPrimaryDisabled : styles.btnPrimary}
                onPress={handleVerifyDeliveryCode}
                disabled={busy || deliveryPin.length !== 6}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Verify Code</Text>}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnOutline}
                onPress={() => { setDeliveryPin(''); }}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.resendCallBtn}
              onPress={handleReAnnounceRiderCode}
              disabled={busy || getResendCooldownRemaining() > 0}>
              {busy ? (
                <ActivityIndicator color={Colors.accent} size="small" />
              ) : getResendCooldownRemaining() > 0 ? (
                <Text style={styles.resendCallBtnText}>Re-announce in {getResendCooldownRemaining()}s</Text>
              ) : (
                <Text style={styles.resendCallBtnText}>Re-send delivery code call to rider</Text>
              )}
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── Package Received (buyer: FormalCourier in InTransit, or DeliveryConfirmed) ── */}
        {detail.status === 'InProgress' && isBuyerView && deliveryRecord && (
          (deliveryRecord!.dispatchType === 'FormalCourier' && deliveryRecord!.status === 'InTransit') ||
          deliveryRecord!.status === 'DeliveryConfirmed'
        ) && (
          <View style={styles.dispatchCodeCard}>
            <Text style={[styles.dispatchCodeTitle, {color: Colors.success}]}>Package Received</Text>
            <Text style={styles.dispatchCodeHint}>
              {deliveryRecord!.dispatchType === 'FormalCourier'
                ? 'Confirm when your formal courier package arrives to start the inspection countdown and upload before/after opening photos.'
                : 'Delivery code verified! Tap below to confirm receipt and start the inspection countdown.'}
            </Text>
            <TouchableOpacity style={styles.btnPrimary} onPress={handleConfirmDeliveryByPin} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Package Received</Text>}
            </TouchableOpacity>
          </View>
        )}

        {/* ── Re-trigger Dispatch Call (seller, funded & pin issued) ──── */}
        {isSeller && deliveryRecord && deliveryRecord!.status === 'DispatchPinIssued' && (
          <>
            <View style={styles.detailDivider} />
            <TouchableOpacity style={styles.btnPrimary} onPress={handleTriggerDispatchCall} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Initiate Handoff Call</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Rider Arrived (buyer, informal delivery in transit) ───── */}
        {detail.status === 'InProgress' && isBuyerView && deliveryRecord && deliveryRecord!.status === 'InTransit' && deliveryRecord!.dispatchType !== 'FormalCourier' && (
          <>
            <View style={styles.detailDivider} />
            <TouchableOpacity style={styles.btnPrimary} onPress={confirmRiderArrived} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Rider Arrived</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnOutline} onPress={handleStillWaiting} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.textMuted} /> : <Text style={styles.btnOutlineText}>Still Waiting</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Inspection Photos Upload (buyer, during grace period) ─── */}
        {(detail.status === 'Delivered' || detail.status === 'Disputed') && (
          <View
            style={styles.dispatchForm}
            onLayout={e => setInspectionSectionY(e.nativeEvent.layout.y)}
          >
            <Text style={styles.dispatchTitle}>Inspection Photos ({inspectionDays * 24}h Window)</Text>
            <Text style={styles.dispatchCodeHint}>
              Capture photos of the package before opening and after opening to aid mediation if any dispute arises.
            </Text>
            {isBuyerView && withinInspectionGrace ? (
              <>
                <TouchableOpacity style={styles.cameraBtn} onPress={() => setBeforeOpeningPhotoUrl(`camera://before/${Date.now()}.jpg`)}>
                  <Text style={styles.cameraBtnText}>
                    {beforeOpeningPhotoUrl ? 'Retake Before-Opening Photo (Camera)' : 'Take Before-Opening Photo (Camera)'}
                  </Text>
                </TouchableOpacity>
                <TextInput style={styles.input} value={beforeOpeningPhotoUrl} onChangeText={setBeforeOpeningPhotoUrl}
                  placeholder="Before-opening photo URI or test URL" placeholderTextColor={colors.textMuted} />
                <TouchableOpacity style={styles.cameraBtn} onPress={() => setAfterOpeningPhotoUrl(`camera://after/${Date.now()}.jpg`)}>
                  <Text style={styles.cameraBtnText}>
                    {afterOpeningPhotoUrl ? 'Retake After-Opening Photo (Camera)' : 'Take After-Opening Photo (Camera)'}
                  </Text>
                </TouchableOpacity>
                <TextInput style={styles.input} value={afterOpeningPhotoUrl} onChangeText={setAfterOpeningPhotoUrl}
                  placeholder="After-opening photo URI or test URL" placeholderTextColor={colors.textMuted} />
                <TouchableOpacity style={styles.btnPrimary} onPress={() => handleSaveInspectionPhotos(false)} disabled={busy}>
                  {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Save Inspection Photos</Text>}
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.dispatchCodeHint}>
                Before photo: {deliveryRecord?.beforeOpeningPhotoUrl || 'Not uploaded'}{'\n'}
                After photo: {deliveryRecord?.afterOpeningPhotoUrl || 'Not uploaded'}
              </Text>
            )}
          </View>
        )}

        <View style={styles.detailDivider} />
        <Text style={styles.subsectionTitle}>Timeline</Text>
        {buildMobileTimeline(detail)}
      </View>

      {/* Actions — refunded transactions are archived: NO action buttons at all.
          The server capability flags (canFund/canCancel/canDispute/...) are already
          false for Refunded/payout states, but the delivery/return-record shortcuts
          are transaction-status-independent — this guard removes every action surface. */}
      {!isRefunded && (
      <View style={styles.actions}>
        {/* ── Dispatch (Seller only, Funded status) ──────────────── */}
        {(detail.canDispatch || detail.status === 'Funded') && isSeller && !showDispatchForm && (
          <TouchableOpacity style={styles.btnPrimary}
            onPress={handleOpenDispatchForm} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Start Delivery</Text>}
          </TouchableOpacity>
        )}

        {detail.canDispatch && isSeller && showDispatchForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Initiate Dispatch</Text>

            <Text style={styles.dispatchCodeLabel}>Informal Courier</Text>
            <View style={styles.dispatchTypeRow}>
              {(['InformalRider', 'BusPark'] as const).map(dt => (
                <TouchableOpacity key={dt}
                  style={[styles.dispatchTypeBtn, dispatchType === dt && styles.dispatchTypeActive]}
                  onPress={() => { setDispatchType(dt); setInformalAck(false); }}>
                  <Text style={[styles.dispatchTypeText, dispatchType === dt && styles.dispatchTypeTextActive]}>
                    {dt === 'InformalRider' ? 'Dispatch Rider' : 'Bus Park'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.dispatchCodeLabel}>Formal Courier</Text>
            <View style={styles.dispatchTypeRow}>
              <TouchableOpacity
                style={[styles.dispatchTypeBtn, isFormalDispatchSelected && styles.dispatchTypeActive]}
                onPress={() => { setDispatchType('FormalCourier'); setHighValueInformalConfirmed(false); setInformalAck(false); }}>
                <Text style={[styles.dispatchTypeText, isFormalDispatchSelected && styles.dispatchTypeTextActive]}>
                  Formal Courier
                </Text>
              </TouchableOpacity>
            </View>

            {isHighValue && isInformalOrBus && !highValueInformalConfirmed && (
              <View style={styles.informalWarning}>
                <Text style={styles.informalWarningTitle}>⚠ High-Value Dispatch Advisory</Text>
                <Text style={styles.informalWarningText}>
                  Goods worth over ₦500,000 are advised to be dispatched using Formal Couriers.
                </Text>
                <View style={styles.dispatchActions}>
                  <TouchableOpacity style={styles.btnOutline} onPress={() => setHighValueInformalConfirmed(true)}>
                    <Text style={styles.btnOutlineText}>Continue</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.btnPrimary} onPress={() => { setDispatchType('FormalCourier'); setHighValueInformalConfirmed(false); }}>
                    <Text style={styles.btnPrimaryText}>Switch</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {isInformalOrBus ? (
              <>
                <TextInput style={styles.input} value={riderName} onChangeText={setRiderName}
                  placeholder="Name (Dispatch Rider / Bus Driver) *" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={riderPhone} onChangeText={setRiderPhone}
                  placeholder="Phone number *" keyboardType="phone-pad" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={pickupStation} onChangeText={setPickupStation}
                  placeholder="Pickup Station or Park *" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={pickupStationAddress} onChangeText={setPickupStationAddress}
                  placeholder="Station / drop-off address (optional)" placeholderTextColor={colors.textMuted} />
              </>
            ) : (
              <>
                <TextInput style={styles.input} value={courierName} onChangeText={setCourierName}
                  placeholder="Name of courier service (e.g. GIG, DHL) *" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={courierDropOff} onChangeText={setCourierDropOff}
                  placeholder="Drop-off location (courier office or branch) *" placeholderTextColor={colors.textMuted} />
                <TextInput style={styles.input} value={courierTrackingCode} onChangeText={setCourierTrackingCode}
                  placeholder="Tracking number *" placeholderTextColor={colors.textMuted} />
                <Text style={styles.dispatchCodeLabel}>Delivery Type</Text>
                <View style={styles.dispatchTypeRow}>
                  {(['Pickup', 'DoorDelivery'] as const).map(delType => (
                    <TouchableOpacity key={delType}
                      style={[styles.dispatchTypeBtn, courierDeliveryType === delType && styles.dispatchTypeActive]}
                      onPress={() => setCourierDeliveryType(delType)}>
                      <Text style={[styles.dispatchTypeText, courierDeliveryType === delType && styles.dispatchTypeTextActive]}>
                        {delType === 'Pickup' ? 'Pickup' : 'Door Delivery'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <TouchableOpacity style={styles.cameraBtn} onPress={() => setHandoffPhotoUrl(`camera://handoff/${Date.now()}.jpg`)}>
              <Text style={styles.cameraBtnText}>
                {handoffPhotoUrl ? 'Retake Handover Photo (Camera)' : 'Take Handover Photo (Camera *)'}
              </Text>
            </TouchableOpacity>
            <TextInput style={styles.input} value={handoffPhotoUrl} onChangeText={setHandoffPhotoUrl}
              placeholder="Camera photo URI or test https://... URL *"
              placeholderTextColor={colors.textMuted} />

            {isInformalOrBus && (
              <>
                <View style={styles.informalWarning}>
                  <Text style={styles.informalWarningTitle}>
                    ⚠ {dispatchType === 'BusPark' ? 'Bus Park' : 'Dispatch Rider'} — split-code verification required
                  </Text>
                  <Text style={styles.informalWarningText}>
                    There is no formal courier tracking. PayGuard will call your rider/driver with your
                    6-digit Dispatch Code after you submit.
                  </Text>
                </View>
                <TouchableOpacity style={styles.ackRow} onPress={() => setInformalAck(!informalAck)}
                  accessibilityRole="checkbox" accessibilityState={{checked: informalAck}}
                  accessibilityLabel="Accept dispatch risk without formal tracking">
                  <View style={[styles.ackCheckbox, informalAck && styles.ackCheckboxActive]}>
                    {informalAck ? <Text style={styles.ackCheckmark}>✓</Text> : null}
                  </View>
                  <Text style={styles.ackLabel}>
                    I understand and accept the risk of dispatching via informal courier
                  </Text>
                </TouchableOpacity>
              </>
            )}

            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleSubmitDispatch}
                disabled={
                  busy ||
                  !handoffPhotoUrl.trim() ||
                  (isFormalDispatchSelected
                    ? (!courierName.trim() || !courierDropOff.trim() || !courierTrackingCode.trim())
                    : (!riderName.trim() || !riderPhone.trim() || !pickupStation.trim() || !informalAck || (isHighValue && !highValueInformalConfirmed)))
                }>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Submit Dispatch</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => setShowDispatchForm(false)}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Fund (Buyer only, AwaitingFunding) ────────────────── */}
        {detail.canFund && (
          <TouchableOpacity style={styles.btnPrimary} onPress={() => handleAction(() => escrowApi.fund(id), 'Transaction funded!')} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Fund Transaction</Text>}
          </TouchableOpacity>
        )}

        {/* ── Cancel (Buyer, Funded — refund path) ─────────────── */}
        {detail.canCancel && isBuyerView && (
          <>
            <TextInput style={styles.input} value={cancelReason} onChangeText={setCancelReason}
              placeholder="Cancel reason..." autoFocus placeholderTextColor={colors.textMuted} />
            <TouchableOpacity style={styles.btnDanger} onPress={() => confirmCancel(cancelReason)} disabled={busy || !cancelReason.trim()}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Cancel Transaction</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* ── Cancel (Seller, Created/AwaitingFunding — pre-funding) ── */}
        {detail.canCancel && isSeller && !isBuyerView && (
          <>
            <TextInput style={styles.input} value={cancelReason} onChangeText={setCancelReason}
              placeholder="Cancel reason..." autoFocus placeholderTextColor={colors.textMuted} />
            <TouchableOpacity style={styles.btnDanger} onPress={() => confirmCancel(cancelReason)} disabled={busy || !cancelReason.trim()}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Cancel Transaction</Text>}
            </TouchableOpacity>
          </>
        )}



        {/* ── Two-step: Dispatch (Seller, code verified → complete dispatch) ── */}
        {detail.status === 'InProgress' && isSeller && deliveryRecord && deliveryRecord!.status === 'DispatchConfirmed' && (
          <>
            <Text style={{color: Colors.success, fontSize: FontSize.sm, marginBottom: Spacing.sm}}>
              ✓ Dispatch code verified.
            </Text>
            <TouchableOpacity style={styles.btnPrimary} onPress={handleConfirmDispatch} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}> Dispatch</Text>}
            </TouchableOpacity>
          </>
        )}



        {/* ── Reissue Delivery (when delivery locked) ───────────── */}
        {deliveryRecord && deliveryRecord!.status === 'DispatchLocked' && deliveryRecord!.hasReissueAvailable && (
          <TouchableOpacity style={styles.btnPrimary} onPress={handleReissueDelivery} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Reissue Delivery</Text>}
          </TouchableOpacity>
        )}

        {/* ── Return: Submit Return Dispatch (Buyer, when return required) ── */}
        {returnRecord && returnRecord.status === 'ReturnRequired' && isBuyerView && !showReturnForm && (
          <TouchableOpacity style={styles.btnWarning} onPress={() => setShowReturnForm(true)} disabled={busy}>
            <Text style={styles.btnWarningText}>Submit Return Dispatch</Text>
          </TouchableOpacity>
        )}

        {showReturnForm && (
          <View style={styles.dispatchForm}>
            <Text style={styles.dispatchTitle}>Return Dispatch</Text>
            <TextInput style={styles.input} value={retRiderName} onChangeText={setRetRiderName}
              placeholder="Rider name *" placeholderTextColor={colors.textMuted} />
            <TextInput style={styles.input} value={retRiderPhone} onChangeText={setRetRiderPhone}
              placeholder="Rider phone *" keyboardType="phone-pad" placeholderTextColor={colors.textMuted} />
            <TextInput style={styles.input} value={retStation} onChangeText={setRetStation}
              placeholder="Pickup station (optional)" placeholderTextColor={colors.textMuted} />
            <TextInput style={styles.input} value={retPhotoUrl} onChangeText={setRetPhotoUrl}
              placeholder="Handoff photo URL *" placeholderTextColor={colors.textMuted} />
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleSubmitReturn}
                disabled={busy || !retRiderName.trim() || !retRiderPhone.trim() || !retPhotoUrl.trim()}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Submit Return</Text>}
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
            <Text style={styles.otpHintText}>
              Enter the 6-digit return PIN you received from the buyer.
            </Text>
            <TextInput style={[styles.input, styles.otpInput]}
              value={returnPin} onChangeText={setReturnPin}
              placeholder="000000" maxLength={6} keyboardType="number-pad"
              placeholderTextColor={colors.textMuted} />
            <View style={styles.dispatchActions}>
              <TouchableOpacity style={styles.btnPrimary} onPress={handleConfirmReturnByPin}
                disabled={busy || returnPin.length !== 6}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Confirm Receipt</Text>}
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
      )}

      {/* ── Mock Actions (testing shortcuts) — dev builds on a mock-capable server only ── */}
      {mockActionsVisible && (
      <>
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
      </>
      )}

      {error ? <View style={styles.alert}><Text style={styles.alertDanger}>{error}</Text></View> : null}
      {success ? <View style={styles.alertSuccess}><Text style={styles.alertSuccessText}>{success}</Text></View> : null}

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
              <Icons.Transactions size={36} color={colors.textMuted} />
              <Text style={styles.receiptEmptyText}>Receipt not yet available</Text>
            </View>
          )}
        </View>
      )}

      {/* High-impact money actions stay last, after the transaction evidence. */}
      {!isRefunded && (canReleaseFunds || (detail.canDispute && !cancelRequested)) && (
        <View style={styles.bottomActions} testID="transaction-bottom-actions">
          {canReleaseFunds && (
            <>
              <Text style={styles.actionSectionTitle}>Release funds</Text>
              {isBuyerView && (
                <Text style={styles.dispatchCodeHint}>
                  Satisfied with the package? You can release funds early without waiting for the inspection countdown to finish.
                </Text>
              )}
              <TextInput style={styles.input} value={settlementRef} onChangeText={setSettlementRef}
                placeholder="Settlement reference (optional)..." placeholderTextColor={colors.textMuted} />
              <PasswordInput style={styles.input} value={releasePassword} onChangeText={setReleasePassword}
                placeholder="Account password (authorizes this release)" placeholderTextColor={colors.textMuted}
                autoCapitalize="none" />
              <TouchableOpacity style={styles.btnPrimary} onPress={() => handleAction(() => escrowApi.release(id, {settlementReference: settlementRef.trim() || `RLS-${Date.now()}`}, releasePassword), 'Funds released!', () => setReleasePassword(''))} disabled={busy || !releasePassword.trim()}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Release Funds</Text>}
              </TouchableOpacity>
            </>
          )}
          {detail.canDispute && !cancelRequested && (
            <>
              <Text style={styles.actionSectionTitle}>Open dispute</Text>
              <TextInput style={styles.input} value={disputeReason} onChangeText={setDisputeReason}
                placeholder="What went wrong? This reason goes to the mediator..." placeholderTextColor={colors.textMuted}
                multiline />
              <PasswordInput style={styles.input} value={disputePassword} onChangeText={setDisputePassword}
                placeholder="Account password (authorizes this dispute)" placeholderTextColor={colors.textMuted}
                autoCapitalize="none" />
              <TouchableOpacity style={styles.btnDanger} onPress={() => handleAction(() => escrowApi.dispute(id, disputePassword, disputeReason), 'Dispute opened.', () => { setDisputeReason(''); setDisputePassword(''); })} disabled={busy || cancelRequested || !disputeReason.trim() || !disputePassword.trim()}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnDangerText}>Open Dispute</Text>}
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </ScrollView>

    <Modal visible={showInspectionNotice} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.noticeOverlay}>
        <View style={styles.noticeCard}>
          <Text style={styles.dispatchTitle}>Package Inspection Photos</Text>
          <Text style={styles.dispatchCodeHint}>
            Please upload camera photos of your package before opening and after opening. This helps
            our team review and mediate fairly if a dispute arises. You can upload anytime during the
            inspection countdown grace period.
          </Text>
          <View style={styles.dispatchActions}>
            <TouchableOpacity style={styles.btnOutline} onPress={() => {
              setInspectionNoticeDismissed(true);
              scrollViewRef.current?.scrollTo({y: inspectionSectionY, animated: true});
            }}>
              <Text style={styles.btnOutlineText}>Upload Before Photos</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnPrimary} onPress={() => handleSaveInspectionPhotos(true)} disabled={busy}>
              <Text style={styles.btnPrimaryText}>Agree</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    </>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  Position: { position:'relative', paddingLeft: 28 },
  stageSpine: {position:'absolute', left: 11, top: 10, bottom: 10, width: 2, backgroundColor: colors.border, borderRadius: 1},
  stageDot: {position:'absolute', left: -22, top: 3, borderWidth: 2, alignItems:'center', justifyContent:'center'},
  stageDotActiveShadow: {shadowColor: Colors.warning, shadowOffset: {width:0,height:0}, shadowOpacity:0.5, shadowRadius: 6, elevation: 6},
  stageDotTerminal: {position:'absolute', left: -22, top: 3, width: 12, height: 12, borderRadius: 6, borderWidth: 2, alignItems:'center', justifyContent:'center'},
  stageTitle: {fontSize: FontSize.md, fontWeight: '600'},
  stageTime: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 1},
  stageDesc: {fontSize: FontSize.xs, color: colors.textMuted, lineHeight: 16, marginTop: 2},
  stageDescTerminal: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 2},
  otpInput: {fontSize: FontSize['4xl'], letterSpacing: 8, textAlign: 'center', fontFamily: 'monospace'},
  otpHintText: {color: colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md},
  PaddingBottom: { paddingBottom: 20, position:'relative' },
  Width: { width:6,height:6,borderRadius:3,backgroundColor:'#fff' },
  PaddingLeft: { paddingLeft: 4 },
  PaddingBottom2: { paddingBottom: 0, position:'relative' },
  Width2: { width:6,height:2,backgroundColor:'#fff',borderRadius:1 },
  PaddingLeft2: { paddingLeft: 4 },
  Flex: { flex: 1 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  headerCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.md},
  ref: {fontSize: FontSize.xs, color: colors.textMuted},
  amount: {fontSize: 36, fontWeight: '700', color: colors.text, marginBottom: Spacing.sm},
  currency: {fontSize: FontSize.xl, fontWeight: '500', color: colors.textSecondary},
  desc: {color: colors.textSecondary, fontSize: FontSize.md},
  descWrap: {marginBottom: 4},
  descCategory: {fontSize: FontSize.xs2, color: colors.textMuted, marginBottom: 2},
  notFound: {color: colors.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  detailCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: colors.text, marginBottom: Spacing.md},
  detailRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.sm},
  detailLabel: {fontSize: FontSize.sm, color: colors.textMuted},
  detailValue: {fontSize: FontSize.sm, fontWeight: '500', color: colors.text, maxWidth: '62%', textAlign: 'right'},
  subsectionTitle: {fontSize: FontSize.md, fontWeight: '700', color: colors.textSecondary, marginTop: Spacing.sm, marginBottom: Spacing.xs},
  detailDivider: {height: 1, backgroundColor: colors.border, marginVertical: Spacing.md},
  codeValue: {fontFamily: 'monospace', fontSize: FontSize.xl, letterSpacing: 4},
  progressLine: {height: 3, backgroundColor: colors.bgSecondary, borderRadius: 2, overflow: 'hidden', marginTop: Spacing.lg},

  refundBanner: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md,
    backgroundColor: 'rgba(34,197,94,0.08)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.lg},
  refundBannerIcon: {width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(34,197,94,0.15)',
    justifyContent: 'center', alignItems: 'center'},
  refundBannerTitle: {fontSize: FontSize.md, fontWeight: '700', color: Colors.success},
  refundBannerText: {fontSize: FontSize.sm, color: colors.textSecondary, marginTop: 2, lineHeight: 18},
  refundBannerRef: {fontSize: FontSize.xs, color: colors.textMuted, fontFamily: 'monospace', marginTop: 6},
  refundBannerDanger: {backgroundColor: 'rgba(245,158,11,0.08)', borderColor: 'rgba(245,158,11,0.30)'},
  refundBannerIconDanger: {backgroundColor: 'rgba(245,158,11,0.15)'},
  actions: {gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg},
  bottomActions: {gap: Spacing.md, marginTop: Spacing.xl, paddingTop: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border},
  actionSectionTitle: {fontSize: FontSize.md, fontWeight: '700', color: colors.text, marginTop: Spacing.sm},
  input: {backgroundColor: colors.bgSecondary, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md},
  btnPrimary: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  btnPrimaryDisabled: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center', opacity: 0.4},
  btnPrimaryText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
  btnDanger: {backgroundColor: Colors.dangerDeep, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  btnDangerText: {color: '#fff', fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
  alert: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.md},
  alertDanger: {color: Colors.danger, fontSize: FontSize.md},
  alertSuccess: {backgroundColor: Colors.successLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.md},
  alertSuccessText: {color: Colors.success, fontSize: FontSize.md},
  progressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 2},
  progressCard: {display: 'none'},
  progressHeader: {display: 'none'},
  progressLabel: {display: 'none'},
  progressPct: {display: 'none'},
  progressBar: {display: 'none'},
  progressLabels: {display: 'none'},
  progressEnd: {display: 'none'},
  timelineCard: {display: 'none'},
  timelineItem: {flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.sm},
  timelineDot: {width: 12, height: 12, borderRadius: 6, marginTop: 4},
  timelineContent: {flex: 1},
  timelineStatus: {fontWeight: '600', fontSize: FontSize.md, color: colors.text},
  timelineDate: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 2},
  timelineNotes: {fontSize: FontSize.xs, color: colors.textSecondary, marginTop: 2},

  // Dispatch code card styles
  dispatchCodeCard: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.accent,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  dispatchCodeTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
  },
  dispatchCodeHint: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  callPlacingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  callPlacingText: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '500',
  },
  resendCallBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    marginTop: Spacing.xs,
  },
  resendCallBtnText: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  dispatchCodeAssurance: {
    fontSize: FontSize.xs,
    color: colors.textMuted,
    marginTop: -Spacing.xs,
  },
  antiPhishingWarning: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    fontWeight: '600',
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  // Dispatch form styles
  dispatchForm: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  dispatchTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: colors.text,
    marginBottom: Spacing.sm,
  },
  // The seller's own half of the split. Kept visually distinct from the inputs below it:
  // these digits are the thing to copy onto a slip, not something to edit.
  dispatchCodeBox: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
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
  dispatchWarning: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    fontWeight: '600',
  },
  informalWarning: {
    backgroundColor: Colors.warningLight,
    borderWidth: 1,
    borderColor: Colors.warning,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  informalWarningTitle: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    fontWeight: '700',
    marginBottom: 4,
  },
  informalWarningText: {
    fontSize: FontSize.xs,
    color: colors.textSecondary,
    lineHeight: 16,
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
    borderColor: colors.border,
    backgroundColor: colors.bgSecondary,
  
    justifyContent: 'center',},
  dispatchTypeActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  dispatchTypeText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
  
    textAlign: 'center',},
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
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgSecondary,
  },
  ackCheckboxActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accent,
  },
  ackCheckmark: {
    fontSize: FontSize.xs,
    color: colors.onAccent,
    fontWeight: '700',
  },
  ackLabel: {
    flex: 1,
    fontSize: FontSize.xs,
    color: colors.textSecondary,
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
    borderColor: colors.border,
    padding: Spacing.lg,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  btnOutlineText: {
    color: colors.textMuted,
    fontWeight: '600',
    fontSize: FontSize.xl,
  
    textAlign: 'center',},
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
  
    textAlign: 'center',},

  // Receipt styles
  receiptCard: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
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
    color: colors.text,
  },
  receiptVerifiedBadge: {
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  receiptVerifiedText: {
    fontSize: FontSize.xs2,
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
    color: colors.textMuted,
  },
  receiptRefValue: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.accent,
    fontFamily: 'monospace',
  },
  receiptDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: Spacing.md,
  },
  receiptAmountRow: {
    alignItems: 'center',
    marginVertical: Spacing.sm,
  },
  receiptAmountLabel: {
    fontSize: FontSize.xs,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  receiptAmount: {
    fontSize: FontSize['6xl'],
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.5,
  },
  receiptCurrency: {
    fontSize: FontSize.lg,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  receiptLabel: {
    fontSize: FontSize.sm,
    color: colors.textMuted,
  },
  receiptValue: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    color: colors.text,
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
    fontSize: FontSize.xs2,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  receiptEmpty: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
  },

  receiptEmptyText: {
    fontSize: FontSize.sm,
    color: colors.textMuted,
  },

  // Mock Actions styles
  mockToggle: {
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  mockToggleText: {
    fontSize: FontSize.sm,
    color: colors.textMuted,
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
  
    justifyContent: 'center',},
  mockBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: FontSize.md,
    fontFamily: 'monospace',
  
    textAlign: 'center',},
mockHint: {
    fontSize: FontSize.xs,
    color: colors.textMuted,
    marginTop: Spacing.sm,
    fontStyle: 'italic',
  },

  // IVR Outcome styles (DD-T12)
  ivrOutcomeMessage: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: 'rgba(245,158,11,0.15)',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
    fontSize: FontSize.sm,
    color: Colors.warning,
    textAlign: 'center',
  },
  buyerInstruction: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: 'rgba(34,197,94,0.1)',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.2)',
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Colors.success,
    textAlign: 'center',
  },
  lockoutMessage: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
  },
  lockoutTitle: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.danger,
    marginBottom: Spacing.xs,
  },
  cameraBtn: {
    backgroundColor: Colors.accentLight,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  cameraBtnText: {
    color: Colors.accent,
    fontWeight: '700',
    fontSize: FontSize.sm,
  },
  noticeOverlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  noticeCard: {
    backgroundColor: colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 420,
    gap: Spacing.md,
  },

});
