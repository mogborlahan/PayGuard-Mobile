import React, {useEffect, useRef, useState, useCallback} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Linking,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useNotice} from '../../context/NoticeContext';
import {paymentsApi} from '../../api/payments';
import {escrowApi} from '../../api/escrow';
import {PaymentParams, VirtualAccountResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import type {ThemeTokens} from '../../theme';
import TransactionTimelineModal from '../../components/TransactionTimelineModal';

function fmtMoney(amount: number, currency = 'NGN') {
  return `${currency} ${(amount || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
}

/**
 * Payment page for a redeemed payment link. The buyer pays into the escrow
 * via Paystack (card/bank) or a BaaS dedicated virtual account (bank transfer).
 * Polls the transaction until it becomes Funded, then shows a success state
 * with the status + timeline modal.
 */
export default function PaymentScreen({route, navigation}: any) {
  const params: PaymentParams = route.params;
  const {user} = useAuth();
  const toast = useToast();
  const notice = useNotice();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [virtualAccount, setVirtualAccount] = useState<VirtualAccountResult | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [vaLoading, setVaLoading] = useState(false);
  const [funded, setFunded] = useState(false);
  const [polling, setPolling] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [mocking, setMocking] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollAttemptsRef = useRef(0);
  const mountedRef = useRef(true);
  // Stop polling after ~2 minutes (24 × 5s) if the webhook never confirms.
  const MAX_POLL_ATTEMPTS = 24;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Poll the transaction until funded (webhook marks it Funded for BaaS transfers).
  const startPolling = useCallback(() => {
    if (pollRef.current) return;
    pollAttemptsRef.current = 0;
    setPollTimedOut(false);
    setPolling(true);
    pollRef.current = setInterval(async () => {
      pollAttemptsRef.current += 1;
      try {
        const detail = await escrowApi.getDetail(params.transactionId);
        if (!mountedRef.current) return;
        // A cancelled/refunded transaction may surface in an internal payout state;
        // the headline displayStatus still reads "Refunded"/"Cancelled" and must
        // stop the poll (the escrow is no longer waiting on funding).
        const effStatus = detail?.displayStatus || detail?.status;
        if (['Funded', 'InProgress', 'Delivered', 'Released',
             'Cancelled', 'Refunded', 'Disputed'].includes(effStatus)) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setPolling(false);
          setPollTimedOut(false);
          if (['Funded', 'InProgress', 'Delivered', 'Released'].includes(effStatus)) {
            setFunded(true);
            toast.show('Payment confirmed! Funds secured in escrow.', 'success');
          }
        } else if (pollAttemptsRef.current >= MAX_POLL_ATTEMPTS) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setPolling(false);
          setPollTimedOut(true);
          toast.show(
            'Payment confirmation timed out. Try again or check Transactions.',
            'warning');
        }
      } catch {}
    }, 5000);
  }, [params.transactionId, toast]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    setPolling(false);
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  // ── Paystack (card / bank) ────────────────────────────────────────
  const handlePaystack = async () => {
    if (!user?.email) {
      notice.error('Email required', 'A verified email is required to pay. Update it in Profile.');
      return;
    }
    setInitializing(true);
    try {
      const result = await paymentsApi.initialize({
        transactionId: params.transactionId,
        amount: params.amount,
        currency: params.currency,
        email: user.email,
        callbackUrl: undefined,
      });
      if (!mountedRef.current) return;

      if (result.paystackAuthorizationUrl) {
        await Linking.openURL(result.paystackAuthorizationUrl);
        // On return, verify with the backend and poll until funded.
        try {
          await paymentsApi.verify(result.paystackReference || params.reference);
        } catch {}
        startPolling();
      } else {
        toast.show('Payment link opened in browser. Complete it to fund the escrow.', 'info');
        startPolling();
      }
    } catch {
      if (mountedRef.current) {
        notice.error('Payment unavailable', 'We couldn\u2019t start your payment. Please retry.');
      }
    }
    if (mountedRef.current) setInitializing(false);
  };

  // ── BaaS virtual account (bank transfer) ──────────────────────────
  const loadVirtualAccount = useCallback(async () => {
    setVaLoading(true);
    try {
      const va = await paymentsApi.getVirtualAccount();
      if (mountedRef.current) setVirtualAccount(va);
    } catch {
      // No active VA — try assigning one for the buyer.
      try {
        const assigned = await paymentsApi.assignVirtualAccount({
          email: user?.email || '',
          firstName: user?.firstName || '',
          lastName: user?.lastName || '',
          phone: user?.phone,
        });
        if (mountedRef.current) setVirtualAccount(assigned);
      } catch {
        if (mountedRef.current) {
          notice.error('Transfer details unavailable', 'We couldn\u2019t set up your bank transfer. Please retry.');
        }
      }
    }
    if (mountedRef.current) setVaLoading(false);
  }, [user, notice]);

  useEffect(() => {
    if (params.transactionId) loadVirtualAccount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.transactionId]);

  const handleBankTransferDone = () => {
    toast.show('Checking transfer status…', 'info');
    startPolling();
  };

  // ── Mock funding (test/dev only) ───────────────────────────────
  // Lets the full flow complete end-to-end without a real Paystack/BaaS
  // settlement: calls the dev mock endpoint to flip the transaction to Funded,
  // then confirms immediately with a one-shot status check.
  const handleMockFunding = async () => {
    setMocking(true);
    try {
      await escrowApi.mockFund(params.transactionId);
      toast.show('Mock payment applied — confirming…', 'info');
      const detail = await escrowApi.getDetail(params.transactionId);
      if (mountedRef.current) {
        if (['Funded', 'InProgress', 'Delivered', 'Released'].includes(detail?.status)) {
          stopPolling();
          setFunded(true);
          toast.show('Payment confirmed! Funds secured in escrow.', 'success');
        } else {
          stopPolling();
          startPolling();
        }
      }
    } catch {
      notice.error('Payment failed', 'We couldn\u2019t confirm your payment. Please retry.');
    } finally {
      setMocking(false);
    }
  };

  const hasDeliveryFee = (params.deliveryFee || 0) > 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Back button — icon only, per universal back-button convention */}
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        accessibilityRole="button" accessibilityLabel="Go back">
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>

      {funded ? (
        <View style={styles.successCard}>
          <View style={styles.successIcon}>
            <Icons.CheckCircle size={40} color={Colors.success} />
          </View>
          <Text style={styles.successTitle}>Payment Confirmed — Funded!</Text>
          <Text style={styles.successDesc}>
            {fmtMoney(params.total, params.currency)} is now secured in escrow. Both you and the
            seller can track the transaction in real time.
          </Text>
          <TouchableOpacity style={styles.timelineBtn} onPress={() => setShowTimeline(true)}
            accessibilityRole="button" accessibilityLabel="View status and timeline">
            <Icons.Clock size={16} color={colors.onAccent} />
            <Text style={styles.timelineBtnText}>View Status & Timeline</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.outlineBtn} onPress={() => navigation.goBack()}
            accessibilityRole="button" accessibilityLabel="Done">
            <Text style={styles.outlineBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Amount summary */}
          <Text style={styles.title}>Complete Your Payment</Text>
          <Text style={styles.subtitle}>{params.description || 'Escrow transaction'}</Text>

          <View style={styles.breakdownCard}>
            {params.sellerName ? (
              <View style={styles.sellerRow}>
                <View style={styles.sellerAvatar}>
                  <Text style={styles.sellerAvatarText}>
                    {(params.sellerName || 'S').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.Flex}>
                  <Text style={styles.sellerName} numberOfLines={1}>{params.sellerName}</Text>
                  {params.sellerTrustScore != null && (
                    <Text style={styles.sellerTrust}>Trust score: {params.sellerTrustScore.toFixed(0)}</Text>
                  )}
                </View>
              </View>
            ) : null}

            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Item amount</Text>
              <Text style={styles.feeValue}>{fmtMoney(params.amount, params.currency)}</Text>
            </View>
            {hasDeliveryFee && (
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Delivery fee</Text>
                <Text style={styles.feeValue}>{fmtMoney(params.deliveryFee, params.currency)}</Text>
              </View>
            )}
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Platform fee (1%)</Text>
              <Text style={styles.feeValue}>{fmtMoney(params.buyerFee, params.currency)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{fmtMoney(params.total, params.currency)}</Text>
            </View>
          </View>

          {/* Payment method: Paystack */}
          <View style={styles.methodCard}>
            <View style={styles.methodHeader}>
              <View style={styles.methodIcon}><Icons.Shield size={18} color={Colors.accent} /></View>
              <View style={styles.Flex2}>
                <Text style={styles.methodTitle}>Pay with Card / Bank</Text>
                <Text style={styles.methodDesc}>Secure checkout via Paystack (cards, USSD, bank transfer)</Text>
              </View>
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, initializing && styles.btnDisabled]}
              onPress={handlePaystack}
              disabled={initializing}
              accessibilityRole="button"
              accessibilityLabel={`Pay ${fmtMoney(params.total, params.currency)} with card or bank`}
              accessibilityState={{disabled: initializing, busy: initializing}}>
              {initializing
                ? <ActivityIndicator color={colors.onAccent} size="small" />
                : <Text style={styles.primaryBtnText}>Pay {fmtMoney(params.total, params.currency)}</Text>}
            </TouchableOpacity>
          </View>

          {/* Payment method: BaaS bank transfer */}
          <View style={styles.methodCard}>
            <View style={styles.methodHeader}>
              <View style={styles.methodIcon}><Icons.DollarSign size={18} color={Colors.escrow} /></View>
              <View style={styles.Flex3}>
                <Text style={styles.methodTitle}>Bank Transfer (BaaS)</Text>
                <Text style={styles.methodDesc}>Transfer into a dedicated account to fund escrow</Text>
              </View>
            </View>

            {vaLoading ? (
              <ActivityIndicator color={Colors.accent} style={{marginVertical: Spacing.md}} />
            ) : virtualAccount ? (
              <View style={styles.vaBox}>
                <View style={styles.vaRow}>
                  <Text style={styles.vaLabel}>Bank</Text>
                  <Text style={styles.vaValue}>{virtualAccount.bankName}</Text>
                </View>
                <View style={styles.vaRow}>
                  <Text style={styles.vaLabel}>Account Number</Text>
                  <Text style={[styles.vaValue, styles.FontFamily]}>{virtualAccount.accountNumber}</Text>
                </View>
                <View style={styles.vaRow}>
                  <Text style={styles.vaLabel}>Account Name</Text>
                  <Text style={styles.vaValue} numberOfLines={1}>{virtualAccount.accountName}</Text>
                </View>
                <TouchableOpacity style={styles.copyBtn} onPress={() => {
                  notice.info('Bank Account', `${virtualAccount.bankName}\n${virtualAccount.accountNumber}\n${virtualAccount.accountName}`, 'Done');
                }} accessibilityRole="button" accessibilityLabel="View or copy bank account details">
                  <Icons.Copy size={14} color={Colors.accent} />
                  <Text style={styles.copyBtnText}>View / Copy Details</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <TouchableOpacity style={styles.secondaryBtn} onPress={handleBankTransferDone} disabled={polling}
              accessibilityRole="button" accessibilityLabel="I have transferred — check payment status"
              accessibilityState={{disabled: polling, busy: polling}}>
              {polling
                ? <ActivityIndicator color={Colors.accent} size="small" />
                : <Text style={styles.secondaryBtnText}>I've Transferred — Check Status</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} onPress={loadVirtualAccount} disabled={vaLoading}
              accessibilityRole="button" accessibilityLabel="Refresh account details"
              accessibilityState={{disabled: vaLoading}}>
              <Text style={styles.ghostBtnText}>Refresh account details</Text>
            </TouchableOpacity>
          </View>

          {polling && (
            <View style={styles.pollingBanner}>
              <ActivityIndicator color={Colors.accent} size="small" />
              <Text style={styles.pollingText}>Waiting for payment confirmation…</Text>
            </View>
          )}

          {/* Test-only shortcut (dev builds) to simulate a successful funding
              so the E2E flow can move past payment without a live gateway. */}
          {!!__DEV__ && (
            <TouchableOpacity
              style={styles.mockBtn}
              onPress={handleMockFunding}
              disabled={mocking || polling}
              activeOpacity={0.8}
              accessibilityRole="button" accessibilityLabel="Simulate payment received (test)"
              accessibilityState={{disabled: mocking || polling, busy: mocking}}>
              {mocking
                ? <ActivityIndicator color={colors.textMuted} size="small" />
                : <Icons.Shield size={14} color={colors.textMuted} />}
              <Text style={styles.mockBtnText}>Simulate payment received (test)</Text>
            </TouchableOpacity>
          )}

          {pollTimedOut && !polling && (
            <View style={styles.timeoutCard}>
              <View style={styles.timeoutIcon}>
                <Icons.Clock size={20} color={Colors.danger} />
              </View>
              <Text style={styles.timeoutTitle}>Still waiting for confirmation</Text>
              <Text style={styles.timeoutDesc}>
                We couldn't confirm your payment yet. Your funds are safe — check again in a moment.
              </Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={startPolling}
                activeOpacity={0.8}
                accessibilityRole="button" accessibilityLabel="Check payment status again">
                <Text style={styles.retryBtnText}>Try again</Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}

      {/* Status + timeline modal (same for both parties) */}
      <TransactionTimelineModal
        visible={showTimeline}
        transactionId={params.transactionId}
        onClose={() => setShowTimeline(false)}
      />
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  FontFamily: { fontFamily: 'monospace' },
  Flex: { flex: 1 },
  Flex2: { flex: 1 },
  Flex3: { flex: 1 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg},
  title: {fontSize: FontSize['3xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 4, lineHeight: 20},

  breakdownCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginTop: Spacing.lg, gap: Spacing.sm},
  sellerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm,
    paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border},
  sellerAvatar: {width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  sellerAvatarText: {color: colors.onAccent, fontWeight: '800', fontSize: FontSize['2xl']},
  sellerName: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  sellerTrust: {fontSize: FontSize.xs, color: Colors.success, marginTop: 2},
  feeRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4},
  feeLabel: {fontSize: FontSize.sm, color: colors.textSecondary},
  feeValue: {fontSize: FontSize.sm, color: colors.text, fontWeight: '500'},
  totalRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.xs, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border},
  totalLabel: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  totalValue: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},

  methodCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginTop: Spacing.lg, gap: Spacing.md},
  methodHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  methodIcon: {width: 38, height: 38, borderRadius: 19, backgroundColor: colors.bgSecondary,
    justifyContent: 'center', alignItems: 'center'},
  methodTitle: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  methodDesc: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 2, lineHeight: 16},

  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    alignItems: 'center', justifyContent: 'center', minHeight: 48,
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
  },
  primaryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  btnDisabled: {opacity: 0.6},
  secondaryBtn: {borderWidth: 1.5, borderColor: Colors.accent, borderRadius: Radius.lg,
    paddingVertical: Spacing.md, alignItems: 'center', justifyContent: 'center', minHeight: 48,
    backgroundColor: Colors.accentLight},
  secondaryBtnText: {color: Colors.accent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  ghostBtn: {alignItems: 'center', paddingVertical: Spacing.xs, minHeight: 48, justifyContent: 'center'},
  ghostBtnText: {fontSize: FontSize.xs, color: colors.textMuted,
    textAlign: 'center',},

  vaBox: {backgroundColor: colors.bgSecondary, borderRadius: Radius.lg, borderWidth: 1,
    borderColor: colors.border, padding: Spacing.md, gap: 6},
  vaRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  vaLabel: {fontSize: FontSize.xs, color: colors.textMuted},
  vaValue: {fontSize: FontSize.sm, color: colors.text, fontWeight: '600'},
  copyBtn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: Spacing.sm, marginTop: Spacing.xs},
  copyBtnText: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600',
    textAlign: 'center',},

  pollingBanner: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, marginTop: Spacing.lg},
  pollingText: {fontSize: FontSize.sm, color: colors.textSecondary},

  mockBtn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: Spacing.sm, minHeight: 48, marginTop: Spacing.lg, borderWidth: 1, borderStyle: 'dashed',
    borderColor: colors.border, borderRadius: Radius.lg},
  mockBtnText: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '600',
    textAlign: 'center',},

  timeoutCard: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: Colors.danger,
    borderRadius: Radius.xl, padding: Spacing.lg, marginTop: Spacing.lg, gap: Spacing.xs,
    alignItems: 'center'},
  timeoutIcon: {width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bgSecondary,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.xs},
  timeoutTitle: {fontSize: FontSize.md, fontWeight: '700', color: Colors.danger, textAlign: 'center'},
  timeoutDesc: {fontSize: FontSize.sm, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 18, marginBottom: Spacing.sm},
  retryBtn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    minHeight: 48, alignSelf: 'stretch'},
  retryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},

  successCard: {alignItems: 'center', gap: Spacing.md, paddingVertical: '20%'},
  successIcon: {width: 72, height: 72, borderRadius: 36, backgroundColor: Colors.successLight,
    justifyContent: 'center', alignItems: 'center'},
  successTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.success, textAlign: 'center'},
  successDesc: {fontSize: FontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20},
  timelineBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.accent,
    borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    justifyContent: 'center',},
  timelineBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  outlineBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    borderWidth: 1, borderColor: colors.border, alignSelf: 'stretch', alignItems: 'center',
    justifyContent: 'center',},
  outlineBtnText: {color: colors.textMuted, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},
});
