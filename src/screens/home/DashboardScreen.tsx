import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useSignalR} from '../../context/SignalRContext';
import {useToast} from '../../context/ToastContext';
import {escrowApi} from '../../api/escrow';
import {trustScoreApi, scoreAppealApi} from '../../api/trustScore';
import {paymentLinkApi} from '../../api/paymentLink';
import {TransactionResult, TrustScoreSelfViewResponse} from '../../types';
import {Colors, Spacing, FontSize, Radius, TouchSlop, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import {Icons} from '../../icons';
import {resetMoreStackTo} from '../../navigation/resetMoreStack';
import {progressFor, parseDescription, sameUser, sellerPayout} from '../../utils/transaction';
import {isKycVerified as kycComplete, kycDisplayStatus} from '../../utils/kyc';
import {scoreTier} from '../../utils/score';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import PasswordInput from '../../components/PasswordInput';
import {useSnapStrip} from '../../hooks/useSnapStrip';

function tierMeta(score: number): {label: string; color: string; light: string} {
  return scoreTier(score, 75, 55, 30);
}

export default function DashboardScreen({navigation}: any) {
  const {user, activeRole, switchRole, refreshProfile} = useAuth();
  const {subscribeTransactionUpdates} = useSignalR();
  const toast = useToast();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [recentTxns, setRecentTxns] = useState<TransactionResult[]>();
  const [trustDetail, setTrustDetail] = useState<TrustScoreSelfViewResponse | null>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [analyticsPrev, setAnalyticsPrev] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showTrustModal, setShowTrustModal] = useState(false);
  const [showAppealModal, setShowAppealModal] = useState(false);
  const [appealText, setAppealText] = useState('');
  const [appealEventId, setAppealEventId] = useState('');
  const [verifyLinkToken, setVerifyLinkToken] = useState('');
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifiedLink, setVerifiedLink] = useState<any>(null);
  const [verifyingLink, setVerifyingLink] = useState(false);
  const mountedRef = useRef(true);

  // ── Escrow value visibility + seller release flow state ─────────────
  const [escrowHidden, setEscrowHidden] = useState(false);

  // Scroll-snap for the Escrow Analytics card strip (seller view only)
  const analyticsSnap = useSnapStrip(Spacing.sm);
  const [releaseTxn, setReleaseTxn] = useState<TransactionResult | null>(null);
  const [releaseRef, setReleaseRef] = useState('');
  const [releasePassword, setReleasePassword] = useState('');
  const [releasing, setReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const initialProfileRef = useRef(false);

  const isKycVerified = kycComplete(user);

  const loadData = useCallback(async () => {
    try {
      const [txns, trustFull, analyticsData] = await Promise.all([
        escrowApi.list(),
        trustScoreApi.getMyTrustScore().catch(() => null),
        paymentLinkApi.getAnalytics().catch(() => null),
      ]);
      if (mountedRef.current) {
        setAnalyticsPrev(analytics);
        setAnalytics(analyticsData);
        setRecentTxns(
          (Array.isArray(txns) ? txns : [])
            .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 5),
        );
      }
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        await loadData();
        // Pull the freshest profile BEFORE the first paint so a verified user's KYC
        // status is never rendered as "Incomplete" — the login response carries no
        // kycStatus, so painting first would flash the "Complete KYC" banner.
        if (!initialProfileRef.current) {
          initialProfileRef.current = true;
          await refreshProfile();
        }
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();
    // Re-load whenever the dashboard regains focus (returning from the detail
    // screen, switching tabs): a dispatch/delivery/refund that happened on the
    // detail screen must show up here WITHOUT a manual pull-to-refresh. The
    // listener is optional-chained so screens rendered without a real navigator
    // (unit tests) degrade to mount-only loading.
    const unsub = navigation?.addListener?.('focus', () => { loadData(); });
    // Live-refresh on SignalR transaction updates (e.g. the buyer opens a dispute on
    // their own device — this dashboard must flip the card to Disputed immediately).
    const unsubUpdates = subscribeTransactionUpdates(() => { loadData(); });
    return () => { mountedRef.current = false; unsub?.(); unsubUpdates?.(); };
  }, [loadData, refreshProfile, navigation, subscribeTransactionUpdates]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    await refreshProfile();
    setRefreshing(false);
  };

  const handleSwitchRole = async () => {
    const err = await switchRole();
    if (err) toast.show(err, 'error');
    else {
      toast.show(`Switched to ${activeRole === 'Buyer' ? 'Seller' : 'Buyer'}`, 'success');
      onRefresh();
    }
  };

  const extractLinkToken = (input: string): string => {
    const trimmed = (input || '').trim();
    if (!trimmed) return '';
    if (trimmed.includes('/pay/')) return trimmed.split('/pay/').pop()?.split('?')[0] || trimmed;
    return trimmed;
  };

  const handleVerifyLink = async () => {
    if (!isKycVerified) {
      toast.show('Complete your KYC verification to accept payment links', 'warning');
      setShowVerifyModal(false);
      setVerifyLinkToken('');
      return;
    }
    if (!verifyLinkToken.trim()) { toast.show('Enter a payment link or token', 'warning'); return; }
    setVerifyingLink(true);
    try {
      const link = await paymentLinkApi.get(extractLinkToken(verifyLinkToken));
      if (link.status !== 'Active') {
        toast.show(`This link is ${link.status.toLowerCase()}. It can no longer be accepted.`, 'error');
        return;
      }
      setVerifiedLink(link);
    } catch {
      toast.show('Invalid payment link', 'error');
    } finally {
      setVerifyingLink(false);
    }
  };

  const handleDeclineLink = async () => {
    if (!verifiedLink) return;
    try {
      await paymentLinkApi.decline(extractLinkToken(verifiedLink.shareUrl) || verifiedLink.id);
      toast.show('Payment link cancelled', 'success');
      setShowVerifyModal(false);
      setVerifiedLink(null);
      setVerifyLinkToken('');
      onRefresh();
    } catch (e: any) {
      toast.show(e?.response?.data?.error || e?.message || 'Failed to cancel link', 'error');
    }
  };

  const handleAgreeAndContinue = async () => {
    if (!verifiedLink) return;
    try {
      const token = extractLinkToken(verifiedLink.shareUrl) || verifiedLink.id;
      const result = await paymentLinkApi.redeem(token);
      setShowVerifyModal(false);
      setVerifiedLink(null);
      setVerifyLinkToken('');
      navigation.navigate('More', {screen: 'Payment', params: {
        transactionId: result.transactionId,
        reference: result.reference,
        amount: result.amount,
        total: result.total,
        buyerFee: result.buyerFee,
        deliveryFee: verifiedLink.deliveryFee || 0,
        currency: result.currency,
        description: result.description || verifiedLink.description,
        sellerName: verifiedLink.sellerName,
        sellerTrustScore: verifiedLink.sellerTrustScore,
        token,
      }});
      onRefresh();
    } catch (e: any) {
      toast.show(e?.response?.data?.error || e?.message || 'Failed to accept payment link', 'error');
    }
  };

  const handleAppeal = async () => {
    if (!appealText.trim()) { toast.show('Enter an appeal reason', 'warning'); return; }
    try {
      await scoreAppealApi.appeal(appealEventId, appealText);
      toast.show('Appeal submitted. An admin will review it.', 'success');
      setShowAppealModal(false);
      setAppealText('');
    } catch {
      toast.show('Failed to submit appeal', 'error');
    }
  };

  // ── Release Payment (seller, Delivered) ─────────────────────────────
  // The dashboard CTA no longer dumps the seller onto the "Details & Delivery"
  // page: it verifies the transaction is actually Delivered with no open
  // dispute, then triggers the funds release right here. The backend stays the
  // authority (the F# state machine rejects release while a dispute is open).
  const handleReleaseTap = async (t: TransactionResult) => {
    let fresh;
    try {
      fresh = await escrowApi.getDetail(t.id);
    } catch {
      toast.show('Could not verify this transaction. Pull to refresh and try again.', 'error');
      return;
    }
    const disputed = !!(fresh?.disputeId) || fresh?.status === 'Disputed' || fresh?.status === 'UnderReview';
    if (disputed) {
      toast.show('A dispute is open on this item — release is on hold until it is resolved.', 'warning');
      navigation.navigate('Disputes');
      return;
    }
    if (fresh?.status !== 'Delivered') {
      toast.show('Funds can only be released after the buyer confirms delivery.', 'warning');
      onRefresh();
      return;
    }
    setReleaseTxn(t);
    setReleaseRef('');
    setReleasePassword('');
    setReleaseError('');
  };

  const handleReleaseSubmit = async () => {
    if (!releaseTxn) return;
    if (!releaseRef.trim() || !releasePassword.trim()) {
      setReleaseError('Settlement reference and account password are required');
      return;
    }
    setReleasing(true);
    setReleaseError('');
    try {
      await escrowApi.release(releaseTxn.id, {settlementReference: releaseRef.trim()}, releasePassword);
      toast.show('Funds released to your bank account!', 'success');
      setReleaseTxn(null);
      setReleaseRef('');
      setReleasePassword('');
      await onRefresh();
    } catch (e: any) {
      setReleaseError(e?.response?.data?.error || e?.message || 'Release failed');
    } finally {
      setReleasing(false);
    }
  };

  if (loading) return <SkeletonLoader />;

  const txns = Array.isArray(recentTxns) ? recentTxns : [];
  // Terminal filtering is computed by the backend (IsTerminal) — a funded transaction
  // that was cancelled and refunded enters an internal payout state while the refund
  // lands and must drop out of "Active Transactions". The local list is only a
  // fallback for older API responses that predate the flag.
  const terminalStatuses = ['Released', 'Cancelled', 'Refunded', 'Closed'];
  const payoutStatuses = ['PayoutInitiated', 'PayoutSettled', 'PayoutFailed'];
  const isTerminalTxn = (t: TransactionResult) =>
    t.isTerminal !== undefined
      ? t.isTerminal
      : terminalStatuses.includes(t.status) ||
        terminalStatuses.includes(t.displayStatus || '') ||
        payoutStatuses.includes(t.status);
  const activeTxns = txns.filter(t => !isTerminalTxn(t));
  // Active escrow value = seller payout (exact).
  // SellerPayout = (EscrowAmount * (1 - SellerFeeBps/10000)) + DeliveryFee
  // When EscrowAmount is not set (legacy transactions), fall back to Amount.
  const fundsInEscrow = txns
    .filter(t => ['Funded', 'InProgress', 'Delivered', 'Disputed'].includes(t.status))
    .reduce((s, t) => s + sellerPayout(t), 0);
  // Pending Escrow = created-but-unfunded escrows (awaiting the buyer's deposit).
  const pendingEscrow = txns
    .filter(t => ['Created', 'AwaitingFunding'].includes(t.status))
    .reduce((s, t) => s + (t.amount || 0), 0);
  const isBuyer = activeRole === 'Buyer';
  const trustScore = user?.trustScore || 0;
  const tier = tierMeta(trustScore);
  const kycStatus = kycDisplayStatus(user);
  const initials = ((user?.firstName?.[0] || '') + (user?.lastName?.[0] || '')).toUpperCase() || 'U';

  function shortId(id: string) { return id ? `${id.substring(0, 8)}...` : '-'; }
  // Item name only — strips the [Category] prefix and the " — " detailed description.
  function itemNameOf(t: TransactionResult): string {
    const name = parseDescription(t.description).name;
    return name === '-' ? shortId(t.reference) : name;
  }
  function formatDate(d: string) { return d ? new Date(d).toLocaleDateString('en-US', {month: 'short', day: 'numeric'}) : '-'; }
  function formatMoney(amount: number, currency = 'NGN') { return `${currency} ${(amount || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`; }

  // Per-transaction role is computed with sameUser (case-insensitive GUID
  // compare — login/JWT casing vs DTO casing can differ), shared with
  // TransactionDetailScreen so both surfaces agree on who the user is here.

  // Primary next action per role + status — the dashboard row CTA answers
  // "what do I do now?" (design-review recommendation). Focus param opens the
  // matching form on the detail screen.
  // The role is per-TRANSACTION: the dashboard lists both the user's buyer-side
  // and seller-side escrows, so a transaction where the user is the SELLER must
  // never offer a buyer action (e.g. "Confirm Delivery" on their own InProgress
  // sale) just because the role pill is currently set to Buyer.
  function nextActionFor(t: TransactionResult, isBuyerOfTxn: boolean): {label: string; focus?: string} | null {
    const s = t.status;
    if (isBuyerOfTxn) {
      if (s === 'AwaitingFunding') return {label: 'Fund Escrow', focus: 'fund'};
      if (s === 'InProgress') return {label: 'Confirm Delivery', focus: 'confirm'};
      if (s === 'Disputed') return {label: 'View Dispute'};
      return null; // waiting on the seller (Funded/Delivered)
    }
    if (s === 'Funded') return {label: 'Start Delivery', focus: 'dispatch'};
    if (s === 'Delivered') return {label: 'Release Payment', focus: 'release'};
    if (s === 'Disputed') return {label: 'View Dispute'};
    return null; // waiting on the buyer (AwaitingFunding/InProgress)
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>

      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.avatar} onPress={() => navigation.navigate('More', {screen: 'Profile'})} hitSlop={{top: 2, bottom: 2, left: 2, right: 2}} activeOpacity={0.8}>
            <Text style={styles.avatarText}>{initials}</Text>
          </TouchableOpacity>
          <View>
            <Text style={styles.greeting}>Welcome back</Text>
            <Text style={styles.userName}>{user?.firstName || 'User'} {user?.lastName || ''}</Text>
          </View>
        </View>
        <TouchableOpacity
          style={[styles.rolePill, isBuyer ? styles.rolePillBuyer : styles.rolePillSeller]}
          onPress={handleSwitchRole}
          hitSlop={{top: 2, bottom: 2, left: 2, right: 2}}
          activeOpacity={0.8}>
          <Icons.Users size={12} color={isBuyer ? Colors.info : Colors.success} />
          <Text style={[styles.rolePillText, {color: isBuyer ? Colors.info : Colors.success}]}>{activeRole}</Text>
        </TouchableOpacity>
      </View>

      {/* KYC Banner — never shown to an already-verified user (kycStatus verified OR escrow IDs present) */}
      {!isKycVerified && ['NotSubmitted', 'Not Submitted', 'Incomplete', undefined].includes(user?.kycStatus) && (
        <TouchableOpacity style={styles.kycBanner} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.8}>
          <View style={styles.kycBannerIconWrap}><Icons.Shield size={16} color={Colors.warning} /></View>
          <View style={styles.Flex}>
            <Text style={styles.kycBannerTitle}>KYC Verification Required</Text>
            <Text style={styles.kycBannerText}>Complete your identity verification to unlock all platform features</Text>
          </View>
          <Icons.ChevronRight size={16} color={Colors.warning} />
        </TouchableOpacity>
      )}

      {/* Hero Escrow Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroGlow} />
        <View style={styles.heroTop}>
          <Text style={styles.heroLabel}>Active Escrow Value</Text>
          <View style={styles.heroTopRight}>
            <View style={styles.heroBadge}>
              <Icons.Shield size={11} color={Colors.accent} />
              <Text style={styles.heroBadgeText}>{activeTxns.length} active</Text>
            </View>
            {/* Hide/show toggle for the active escrow value */}
            <TouchableOpacity
              style={styles.heroHideBtn}
              onPress={() => setEscrowHidden(v => !v)}
              hitSlop={TouchSlop.compact}
              accessibilityLabel={escrowHidden ? 'Show escrow value' : 'Hide escrow value'}>
              {escrowHidden
                ? <Icons.EyeOff size={15} color={colors.textMuted} />
                : <Icons.Eye size={15} color={colors.textMuted} />}
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.heroAmount}>{escrowHidden ? '••••••••••' : formatMoney(fundsInEscrow)}</Text>
        <Text style={styles.heroMicrocopy}>Held securely with our licensed banking partners</Text>

        {/* Pending Escrow strip — created-but-unfunded escrows awaiting deposit */}
        <View style={styles.pendingEscrowStrip}>
          <Icons.Clock size={14} color={Colors.warning} />
          <Text style={styles.pendingEscrowText}>Pending Escrow</Text>
          <Text style={styles.pendingEscrowValue}>{formatMoney(pendingEscrow)}</Text>
        </View>

        <View style={styles.heroDivider} />
        <View style={styles.heroBottom}>
          <TouchableOpacity style={styles.heroStat} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
            <Text style={styles.heroStatLabel}>Trust Standing</Text>
            <View style={styles.heroStatRow}>
              <Text style={[styles.heroStatValue, {color: tier.color}]}>{trustDetail?.standingTier || tier.label}</Text>
              {/* Rendered as an element, never called as a function: the icon components call
                  useTheme() internally, so invoking one here would append its hook to this
                  component's hook list and change the hook order between renders (React would
                  then throw "change in the order of Hooks" — it did, once trust data arrived and
                  this line started rendering after the loading early-return). */}
              {trustScore >= 50
                ? <Icons.TrendingUp size={13} color={Colors.success} />
                : <Icons.TrendingDown size={13} color={Colors.danger} />}
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.heroStat} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
            <Text style={styles.heroStatLabel}>Transactions</Text>
            <Text style={styles.heroStatValue}>{txns.length}</Text>
          </TouchableOpacity>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>KYC</Text>
            <Text style={[styles.heroStatValue, {
              color: kycStatus === 'Verified' ? Colors.success
                : kycStatus === 'Rejected' ? Colors.danger
                : kycStatus === 'Pending' ? Colors.warning
                : colors.textMuted,
            }]}>
              {kycStatus === 'Verified' ? 'Verified'
                : kycStatus === 'Rejected' ? 'Rejected'
                : kycStatus === 'Pending' ? 'Pending'
                : 'Incomplete'}
            </Text>
          </View>
        </View>
      </View>

      {/* Analytics Cards (seller view only) */}
      {!isBuyer && analytics && (
        <>
          <Text style={styles.sectionTitle}>Escrow Analytics</Text>
          {/* Horizontal scroll strip so the analytics never crowd the layout */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.analyticsScroller}
            onLayout={e => analyticsSnap.setViewport(e.nativeEvent.layout.width)}
            {...analyticsSnap.snapProps}
            contentContainerStyle={[styles.analyticsRow, {paddingRight: analyticsSnap.contentPad}]}>
            {/* Total Links + Active merged into a single card */}
            <View style={styles.analyticsCard}
              onLayout={e => analyticsSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}>
              <Icons.PaymentLinks size={14} color={Colors.info} />
              <Text style={styles.analyticsValue}>{analytics.totalLinks || 0}</Text>
              <Text style={styles.analyticsLabel}>Total Links</Text>
              <Text style={styles.analyticsSub}>{analytics.activeLinks || 0} active now</Text>
              {analyticsPrev?.totalLinks != null && analyticsPrev.totalLinks !== analytics.totalLinks && (
                <View style={{position: 'absolute', top: 4, right: 4}}>
                  {analytics.totalLinks > (analyticsPrev?.totalLinks || 0) ? (
                    <View style={styles.trendUp}><Icons.TrendingUp size={10} color={Colors.success} /></View>
                  ) : analytics.totalLinks < (analyticsPrev?.totalLinks || 0) ? (
                    <View style={styles.trendDown}><Icons.TrendingDown size={10} color={Colors.danger} /></View>
                  ) : null}
                </View>
              )}
            </View>
            <View style={styles.analyticsCard}
              onLayout={e => analyticsSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}>
              <Icons.TrendingUp size={14} color={Colors.warning} />
              <Text style={styles.analyticsValue}>{analytics.conversionRate != null ? analytics.conversionRate.toFixed(1) + '%' : '-'}</Text>
              <Text style={styles.analyticsLabel}>Conversion</Text>
              {analyticsPrev?.conversionRate != null && analyticsPrev.conversionRate !== analytics.conversionRate && (
                <View style={{position: 'absolute', top: 4, right: 4}}>
                  {analytics.conversionRate > (analyticsPrev?.conversionRate || 0) ? (
                    <View style={styles.trendUp}><Icons.TrendingUp size={10} color={Colors.success} /></View>
                  ) : analytics.conversionRate < (analyticsPrev?.conversionRate || 0) ? (
                    <View style={styles.trendDown}><Icons.TrendingDown size={10} color={Colors.danger} /></View>
                  ) : null}
                </View>
              )}
            </View>
            <View style={styles.analyticsCard}
              onLayout={e => analyticsSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}>
              <Icons.DollarSign size={14} color={Colors.escrow} />
              <Text style={styles.analyticsValue}>{formatMoney(analytics.totalVolume || 0)}</Text>
              <Text style={styles.analyticsLabel}>Volume</Text>
              {analyticsPrev?.totalVolume != null && analyticsPrev.totalVolume !== analytics.totalVolume && (
                <View style={{position: 'absolute', top: 4, right: 4}}>
                  {analytics.totalVolume > (analyticsPrev?.totalVolume || 0) ? (
                    <View style={styles.trendUp}><Icons.TrendingUp size={10} color={Colors.success} /></View>
                  ) : analytics.totalVolume < (analyticsPrev?.totalVolume || 0) ? (
                    <View style={styles.trendDown}><Icons.TrendingDown size={10} color={Colors.danger} /></View>
                  ) : null}
                </View>
              )}
            </View>
          </ScrollView>
        </>
      )}

      {/* Active Transactions — the user's entire active transaction list */}
      {/* Time Series */}
      {analytics && (
        <View style={styles.timeSeriesContainer}>
          <View style={styles.timeSeriesTitle}>Transaction Trends</View>
          <View style={styles.timeSeriesWrapper}>
            <View style={styles.timeSeriesItem}>
              <Text style={styles.timeSeriesLabel}>Links</Text>
              <View style={styles.timeSeriesPathTotal} />
              <View style={styles.timeSeriesPathConversion} />
              <View style={styles.timeSeriesPathVolume} />
            </View>
            <View style={styles.timeSeriesItem}>
              <Text style={styles.timeSeriesLabel}>Conversion</Text>
              <Text style={styles.timeSeriesValue}>{analytics.conversionRate != null ? analytics.conversionRate.toFixed(1) + '%' : '-'}</Text>
            </View>
            <View style={styles.timeSeriesItem}>
              <Text style={styles.timeSeriesLabel}>Volume</Text>
              <Text style={styles.timeSeriesValue}>{formatMoney(analytics.totalVolume || 0)}</Text>
            </View>
          </View>
        </View>
      )}

      {activeTxns.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Active Transactions</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <Text style={styles.viewAllText}>View all</Text>
            </TouchableOpacity>
          </View>
          {activeTxns.map(t => {
            // Per-transaction role: the user may appear as buyer on some rows and
            // seller on others (the dashboard shows both sides). Deriving the
            // counterparty + CTA from the activeRole pill would show buyer actions
            // on the user's own seller transactions and vice versa.
            const isBuyerOfTxn = sameUser(t.buyerId, user?.userId);
            const otherParty = isBuyerOfTxn ? (t as any).sellerName : (t as any).buyerName;
            const partyName = otherParty || shortId(isBuyerOfTxn ? (t as any).sellerId : (t as any).buyerId);
            const action = nextActionFor(t, isBuyerOfTxn);
            const txnProgress = progressFor(t.status);
            const openDetail = (focusAction?: string) =>
              navigation.navigate('Transactions', {screen: 'TransactionDetail', params: {id: t.id, focusAction}});
            return (
              <TouchableOpacity key={t.id} style={styles.txnRow}
                onPress={() => openDetail()}>
                <View style={styles.txnIconWrap}>
                  <Icons.Transactions size={16} color={Colors.info} />
                </View>
                <View style={styles.Flex2}>
                  <Text style={styles.txnItemName} numberOfLines={1}>{itemNameOf(t)}</Text>
                  <Text style={styles.txnParty}>{partyName} · {formatDate(t.createdAt)}</Text>
                </View>
                <View style={styles.AlignItems}>
                  <Text style={styles.txnAmountCell}>{formatMoney(isBuyerOfTxn ? t.amount : sellerPayout(t))}</Text>
                  <StatusBadge status={t.displayStatus || t.status} size="sm" />
                  {action && (
                    <TouchableOpacity
                      style={styles.txnCta}
                      hitSlop={TouchSlop.compact}
                      activeOpacity={0.8}
                      onPress={(e: any) => {
                        // Nested touchable: stop the event bubbling to the
                        // row's own onPress, which opens the detail WITHOUT
                        // the focus param (that left 'Start Delivery' just
                        // showing the detail page and no dispatch form).
                        e?.stopPropagation?.();
                        // 'Release Payment' is handled in place on the dashboard
                        // (dispute check + release modal) — it must NOT route to
                        // the "Details & Delivery" page.
                        if (action.focus === 'release') { handleReleaseTap(t); return; }
                        openDetail(action.focus);
                      }}>
                      <Text style={styles.txnCtaText}>{action.label}</Text>
                      <Icons.ChevronRight size={12} color={colors.onAccent} />
                    </TouchableOpacity>
                  )}
                  {/* Buyer delivery CTA — rider arrived hint */}
                  {!action && isBuyerOfTxn && t.status === 'InProgress' && (
                    <TouchableOpacity
                      style={[styles.txnCta, {backgroundColor: Colors.info}]}
                      hitSlop={TouchSlop.compact}
                      activeOpacity={0.8}
                      onPress={(e: any) => {
                        e?.stopPropagation?.();
                        openDetail('confirm');
                      }}>
                      <Text style={[styles.txnCtaText, {color: colors.onAccent}]}>Rider Arrived</Text>
                      <Icons.ChevronRight size={12} color={colors.onAccent} />
                    </TouchableOpacity>
                  )}
                </View>
                {/* Slim lifecycle progress bar anchored to the row bottom.
                    Success color at 100% is unreachable on this surface (active
                    rows exclude Released/Completed/Cancelled) but kept for
                    parity with the detail-screen Progress card. */}
                <View
                  style={styles.txnProgressTrack}
                  accessibilityRole="progressbar"
                  accessibilityValue={{min: 0, max: 100, now: txnProgress}}
                  accessibilityLabel={`${txnProgress}% complete`}>
                  <View style={[styles.txnProgressFill, {width: `${txnProgress}%`}, txnProgress >= 100 && {backgroundColor: Colors.success}]} />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Transaction Table */}
      {activeTxns.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionTitle}>Active Transactions</Text>
          </View>
          {activeTxns.map(t => {
            const isBuyerOfTxn = sameUser(t.buyerId, user?.userId);
            const otherParty = isBuyerOfTxn ? (t as any).sellerName : (t as any).buyerName;
            const partyName = otherParty || shortId(isBuyerOfTxn ? (t as any).sellerId : (t as any).buyerId);
            const action = nextActionFor(t, isBuyerOfTxn);
            return (
              <View style={{padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: 'rgba(212,175,55,0.2)'}}>
                <Text style={{fontSize: FontSize.xs2, color: colors.textMuted, textTransform: 'uppercase'}}>{itemNameOf(t)}</Text>
                <Text style={{fontSize: FontSize.xs, color: colors.text}}>{partyName}</Text>
                <Text style={{fontSize: FontSize.xs, color: colors.text}}>{formatDate(t.createdAt)}</Text>
                <Text style={{fontSize: FontSize.xs, color: isBuyerOfTxn ? Colors.success : Colors.warning}}>
                  {isBuyerOfTxn ? t.amount : sellerPayout(t)}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {/* Quick Actions */}
      <View style={styles.quickGrid}>
        {isBuyer ? (
          <>
            <TouchableOpacity
              style={[styles.quickTile, !isKycVerified && styles.quickTileDisabled]}
              onPress={() => isKycVerified ? setShowVerifyModal(true) : navigation.navigate('More', {screen: 'Kyc'})}
              activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.infoLight}, !isKycVerified && styles.qaIconWrapDisabled]}><Icons.PaymentLinks size={18} color={isKycVerified ? Colors.info : colors.textMuted} /></View>
              <Text style={styles.qaLabel}>Verify Link</Text>
              <Text style={styles.qaDesc}>
                {isKycVerified ? 'Accept a seller link' : 'Complete KYC to accept links'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Transactions size={18} color={Colors.success} /></View>
              <Text style={styles.qaLabel}>Transactions</Text>
              <Text style={styles.qaDesc}>View your escrows</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => resetMoreStackTo(navigation, 'PaymentLinks')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.escrowLight}]}><Icons.PaymentLinks size={18} color={Colors.escrow} /></View>
              <Text style={styles.qaLabel}>Payment Links</Text>
              <Text style={styles.qaDesc}>Browse items</Text>
            </TouchableOpacity>
            {!user?.kycEscrowId ? (
              <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={18} color={Colors.warning} /></View>
              <Text style={styles.qaLabel}>Complete KYC</Text>
                <Text style={styles.qaDesc}>Verify your identity</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.quickTile} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: tier.light}]}><Icons.KYC size={18} color={tier.color} /></View>
              <Text style={styles.qaLabel}>Trust Profile</Text>
                <Text style={styles.qaDesc}>{trustDetail?.experienceLabel || 'View standing'}</Text>
              </TouchableOpacity>
            )}
          </>        ) : (
          <>
            <TouchableOpacity style={[styles.quickTile, styles.Width]} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Transactions size={18} color={Colors.success} /></View>
              <Text style={styles.qaLabel}>Transactions</Text>
              <Text style={styles.qaDesc}>View your escrows</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.quickTile, styles.Width]} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: tier.light}]}><Icons.KYC size={18} color={tier.color} /></View>
              <Text style={styles.qaLabel}>Trust Profile</Text>
              <Text style={styles.qaDesc}>{trustDetail?.experienceLabel || 'View standing'}</Text>
            </TouchableOpacity>
            {!user?.kycEscrowId ? (
              <TouchableOpacity style={[styles.quickTile, styles.Width]} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={18} color={Colors.warning} /></View>
                <Text style={styles.qaLabel}>Complete KYC</Text>
                <Text style={styles.qaDesc}>Verify your identity</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[styles.quickTile, styles.Width]} onPress={() => resetMoreStackTo(navigation, 'CreatePaymentLink')} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.infoLight}]}><Icons.PlusCircle size={18} color={Colors.info} /></View>
                <Text style={styles.qaLabel}>Generate Link</Text>
                <Text style={styles.qaDesc}>Create a payment link</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Transaction Map */}
      {activeTxns.length > 0 && (
        <View style={styles.mapContainer}>          <View style={styles.mapHeader}>            <Text style={styles.sectionTitle}>Transaction Map</Text>          </View>          <View style={styles.mapStrip}>            {activeTxns.map(t => {
              const isBuyerOfTxn = sameUser(t.buyerId, user?.userId);
              const otherParty = isBuyerOfTxn ? (t as any).sellerName : (t as any).buyerName;
              const partyName = otherParty || shortId(isBuyerOfTxn ? (t as any).sellerId : (t as any).buyerId);
              const txnProgress = progressFor(t.status);
              const isComplete = t.status === 'Delivered' || t.status === 'Released' || t.status === 'Completed';
              return (
                <View key={t.id} style={styles.mapItem}>                  <View style={styles.mapDot} />                  <Text style={styles.mapLabel}>{itemNameOf(t)}</Text>                  <Text style={styles.mapParty}>{partyName}</Text>                  <View style={styles.mapProgress} />                  <Text style={styles.mapStatus}>{t.status}</Text>
                </View>
              );
            })}          </View>        </View>
      )}

      {/* Empty states */}
      {txns.length === 0 && !isBuyer && (
        <EmptyState icon="" title="No escrows yet"
          message="Create your first escrow transaction or payment link to get started."
          actionLabel="New Escrow" onAction={() => resetMoreStackTo(navigation, 'PaymentLinks')} />
      )}
      {txns.length === 0 && isBuyer && (
        <EmptyState icon="" title="No transactions yet"
          message={isKycVerified
            ? "Ask a seller for their payment link, or paste one below to get started."
            : "Complete your KYC verification to accept and verify payment links from sellers."}
          actionLabel={isKycVerified ? "Paste Payment Link" : "Complete KYC"}
          onAction={() => isKycVerified ? setShowVerifyModal(true) : navigation.navigate('More', {screen: 'Kyc'})} />
      )}

      {/* Trust Score Modal — bottom-sheet style */}
      <Modal visible={showTrustModal} transparent animationType="slide" onRequestClose={() => setShowTrustModal(false)} accessibilityViewIsModal>
        <View style={styles.trustModalOverlay}>
          <TouchableOpacity style={styles.trustModalBackdrop} activeOpacity={1} onPress={() => setShowTrustModal(false)} />
          <View style={styles.trustModalSheet}>
            <View style={styles.trustModalHandle} />
            <Text style={styles.trustModalTitle}>Trust Profile</Text>
            {trustDetail ? (
              <>
                <View style={styles.trustGrid}>
                  <View style={styles.trustCard}>
                    <View style={styles.trustCardHeader}><Icons.Users size={14} color={colors.textMuted} /><Text style={styles.trustCardLabel}>Experience</Text></View>
                    <View style={styles.MarginTop}>
                      <Text style={styles.trustCardBadge}>{trustDetail.experienceLevel}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.experienceLabel}</Text>
                    <Text style={styles.trustCardStat}>{trustDetail.totalCompletedTransactions} completed transactions</Text>
                  </View>
                  <View style={styles.trustCard}>
                    <View style={styles.trustCardHeader}><Icons.Shield size={14} color={colors.textMuted} /><Text style={styles.trustCardLabel}>Standing</Text></View>
                    <View style={styles.MarginTop2}>
                      <Text style={styles.trustCardBadge}>{trustDetail.standingTier}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.standingLabel}</Text>
                    <View style={styles.FlexDirection}>
                      {trustDetail.trend === 'Improving' ? <Icons.TrendingUp size={12} color={Colors.success} /> : trustDetail.trend === 'Declining' ? <Icons.TrendingDown size={12} color={Colors.danger} /> : null}
                      <Text style={[styles.trustCardStat, {color: trustDetail.trend === 'Improving' ? Colors.success : trustDetail.trend === 'Declining' ? Colors.danger : colors.textSecondary}]}>
                        Trend: {trustDetail.trend}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.trustModalSection}>
                  <Text style={styles.trustModalSectionTitle}>Factors</Text>
                  {(trustDetail.factors?.length ?? 0) > 0 ? trustDetail.factors!.map((f: any, i: number) => (
                    <View key={i} style={styles.factorRow}>
                      <Text style={[styles.factorIcon, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : colors.textMuted}]}>
                        {f.direction === 'POSITIVE' ? '+' : f.direction === 'NEGATIVE' ? '−' : '—'}
                      </Text>
                      <Text style={styles.factorLabel}>{f.label}</Text>
                      <Text style={[styles.factorType, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : colors.textMuted}]}>{f.type}</Text>
                    </View>
                  )) : <Text style={styles.emptyHint}>Not enough history yet</Text>}
                </View>
                <View style={styles.trustModalSection}>
                  <Text style={styles.trustModalSectionTitle}>Recent Changes</Text>
                  {(trustDetail.recentChanges?.length ?? 0) > 0 ? trustDetail.recentChanges!.map((c: any, i: number) => (
                    <View key={i} style={styles.changeRow}>
                      <Text style={{color: c.direction === 'UP' ? Colors.success : Colors.danger, fontSize: FontSize.xs2}}>{c.direction === 'UP' ? '▲' : '▼'}</Text>
                      <Text style={styles.changeDate}>{new Date(c.date).toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}</Text>
                      <Text style={styles.changeLabel}>{c.label}</Text>
                      {c.appealable && (
                        <TouchableOpacity style={styles.appealBtn} hitSlop={{top: 4, bottom: 4, left: 4, right: 4}} onPress={() => { setAppealEventId(c.eventId); setShowAppealModal(true); setShowTrustModal(false); }}>
                          <Text style={styles.appealBtnText}>Appeal</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )) : <Text style={styles.emptyHint}>No recent changes</Text>}
                </View>
              </>
            ) : (
              <ActivityIndicator color={Colors.accent} style={styles.MarginVertical} />
            )}
            <TouchableOpacity style={styles.trustModalCloseBtn} onPress={() => setShowTrustModal(false)}>
              <Text style={styles.trustModalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Score Appeal Modal */}
      <Modal visible={showAppealModal} transparent animationType="fade" onRequestClose={() => setShowAppealModal(false)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowAppealModal(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Appeal Score Change</Text>
            <Text style={styles.modalDesc}>Provide a reason for appealing this score change. An admin will review your request.</Text>
            <TextInput style={styles.input} value={appealText} onChangeText={setAppealText} placeholder="Explain why you believe this score change was incorrect..." placeholderTextColor={colors.textMuted} multiline numberOfLines={4} textAlignVertical="top" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowAppealModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalDoneBtn} onPress={handleAppeal}>
                <Text style={styles.modalDoneText}>Submit Appeal</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Verify Payment Link Modal */}
      <Modal visible={showVerifyModal} transparent animationType="fade" onRequestClose={() => { setShowVerifyModal(false); setVerifiedLink(null); setVerifyLinkToken(''); }} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => { setShowVerifyModal(false); setVerifiedLink(null); setVerifyLinkToken(''); }}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Verify Payment Link</Text>
            {!verifiedLink ? (
              <>
                <Text style={styles.modalDesc}>Paste the seller's payment link or token below to view the item details and accept the transaction.</Text>
                <TextInput style={styles.input} value={verifyLinkToken} onChangeText={setVerifyLinkToken} placeholder="Paste the full URL or token here..." placeholderTextColor={colors.textMuted} autoCapitalize="none" />
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => { setShowVerifyModal(false); setVerifyLinkToken(''); }}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalDoneBtn} onPress={handleVerifyLink} disabled={verifyingLink}>
                    {verifyingLink ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.modalDoneText}>Verify & View</Text>}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalDesc}>Review the transaction details before accepting.</Text>

                {/* Seller */}
                <View style={styles.verifySellerRow}>
                  <View style={styles.verifySellerAvatar}>
                    <Text style={[styles.verifySellerName, styles.verifySellerInitial, {color: colors.onAccent}]}>
                      {(verifiedLink.sellerName || 'S').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.Flex3}>
                    <Text style={[styles.verifySellerName, {color: colors.text}]} numberOfLines={1}>
                      {verifiedLink.sellerName || 'Verified Seller'}
                    </Text>
                    <Text style={styles.verifySellerTrust}>
                      {verifiedLink.sellerTrustScore != null
                        ? `Trust score: ${verifiedLink.sellerTrustScore.toFixed(0)}`
                        : 'Verified seller'}
                    </Text>
                  </View>
                </View>

                {/* Item */}
                <View style={{marginBottom: Spacing.md}}>
                  <Text style={[styles.verifyItemLabel, {color: colors.textMuted}]}>
                    {verifiedLink.category}
                  </Text>
                  <Text style={[styles.verifyItemTitle, {color: colors.text}]}>
                    {verifiedLink.description}
                  </Text>
                  {verifiedLink.detailedDescription ? (
                    <Text style={[styles.verifyItemDesc, {color: colors.textSecondary}]}>
                      {verifiedLink.detailedDescription}
                    </Text>
                  ) : null}
                </View>

                {/* Amounts */}
                <View style={styles.FlexDirection2}>
                  <Text style={[styles.verifyAmountLabel, {color: colors.textSecondary}]}>Item amount</Text>
                  <Text style={[styles.verifyAmountValue, {color: colors.text}]}>
                    {formatMoney(verifiedLink.escrowAmount || verifiedLink.totalPrice)}
                  </Text>
                </View>
                {(verifiedLink.deliveryFee || 0) > 0 && (
                  <View style={styles.FlexDirection3}>
                    <Text style={[styles.verifyAmountLabel, {color: colors.textSecondary}]}>Delivery fee</Text>
                    <Text style={[styles.verifyAmountValue, {color: colors.text}]}>
                      {formatMoney(verifiedLink.deliveryFee)}
                    </Text>
                  </View>
                )}
                <View style={styles.FlexDirection4}>
                  <Text style={[styles.verifyAmountLabel, {color: colors.textSecondary}]}>Platform fee (1%)</Text>
                  <Text style={[styles.verifyAmountValue, {color: colors.text}]}>
                    {formatMoney(verifiedLink.buyerFee)}
                  </Text>
                </View>
                <View style={[styles.verifyTotalRow, {borderTopColor: colors.border}]}>
                  <Text style={[styles.verifyTotalLabel, {color: colors.text}]}>Total</Text>
                  <Text style={styles.verifyTotalValue}>
                    {formatMoney(verifiedLink.totalPrice)}
                  </Text>
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={handleDeclineLink}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalDoneBtn} onPress={handleAgreeAndContinue}>
                    <Text style={styles.modalDoneText}>Agree & Continue</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Release Funds Modal — seller triggers the release from the dashboard
          (no open dispute confirmed) without leaving the active-transactions list */}
      <Modal visible={!!releaseTxn} transparent animationType="fade" onRequestClose={() => setReleaseTxn(null)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => !releasing && setReleaseTxn(null)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Release Funds</Text>
            <Text style={styles.modalDesc}>
              {releaseTxn
                ? `No dispute is open on "${itemNameOf(releaseTxn)}". Enter your settlement reference and password to release ${formatMoney(sellerPayout(releaseTxn))} to your bank account.`
                : ''}
            </Text>
            <TextInput style={styles.input} value={releaseRef} onChangeText={setReleaseRef}
              placeholder="Settlement reference" placeholderTextColor={colors.textMuted}
              autoCapitalize="none" autoCorrect={false} />
            <PasswordInput style={styles.input} value={releasePassword} onChangeText={setReleasePassword}
              placeholder="Account password (authorizes this release)" placeholderTextColor={colors.textMuted}
              autoCapitalize="none" />
            {releaseError ? (
              <View style={styles.releaseErrorBox}><Text style={styles.releaseErrorText}>{releaseError}</Text></View>
            ) : null}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setReleaseTxn(null)} disabled={releasing}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalDoneBtn} onPress={handleReleaseSubmit} disabled={releasing}>
                {releasing ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.modalDoneText}>Release Funds</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  Width: { width: '30%' },
  Flex: { flex: 1 },
  Flex2: { flex: 1 },
  AlignItems: { alignItems: 'flex-end', gap: 4 },
  MarginTop: { marginTop: 4 },
  MarginTop2: { marginTop: 4 },
  FlexDirection: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  MarginVertical: { marginVertical: 40 },
  Flex3: { flex: 1 },
  FlexDirection2: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  FlexDirection3: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  FlexDirection4: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.lg},
  headerLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  avatar: {width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: colors.onAccent, fontWeight: '800', fontSize: FontSize['2xl']},
  greeting: {fontSize: FontSize.xs, color: colors.textMuted},
  userName: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  rolePill: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md, paddingVertical: 6, minHeight: 44, borderRadius: Radius.pill, borderWidth: 1.5,
    justifyContent: 'center',},
  rolePillBuyer: {borderColor: 'rgba(96,165,250,0.4)', backgroundColor: 'rgba(96,165,250,0.10)'},
  rolePillSeller: {borderColor: 'rgba(34,197,94,0.4)', backgroundColor: 'rgba(34,197,94,0.10)'},
  rolePillText: {fontSize: FontSize.sm, fontWeight: '700',
    textAlign: 'center',},

  // KYC banner
  kycBanner: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)', borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.lg, gap: Spacing.sm},
  kycBannerIconWrap: {width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(245,158,11,0.15)', justifyContent: 'center', alignItems: 'center'},
  kycBannerTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.warning},
  kycBannerText: {fontSize: FontSize.xs2, color: colors.textSecondary, marginTop: 1},

  // Hero escrow card - iridescent accent per design system
  heroCard: {
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    // Iridescent tint using app accent #d4af37
    // No borders - clean minimal look per requirements
    // Box-shadow from design system
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
    overflow: 'hidden',
  },
  heroGlow: {position: 'absolute', top: -60, right: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(212,175,55,0.08)'},
  heroTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm},
  heroTopRight: {flexDirection: 'row', alignItems: 'center', gap: 8},
  heroLabel: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5},
  heroBadge: {flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.accentLight, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4},
  heroBadgeText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '700'},
  heroHideBtn: {width: 30, height: 30, borderRadius: 15, backgroundColor: colors.bgSecondary, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.border},
  pendingEscrowStrip: {flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(212,175,55,0.08)', borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 8, marginBottom: Spacing.lg},
  pendingEscrowText: {flex: 1, fontSize: FontSize.xs, color: colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5},
  pendingEscrowValue: {fontSize: FontSize.md, fontWeight: '700', color: Colors.warning},
  heroAmount: {fontSize: FontSize['6xl'], fontWeight: '800', color: colors.text, letterSpacing: -0.5, marginBottom: 2},
  heroMicrocopy: {fontSize: FontSize.xs2, color: colors.textMuted, marginBottom: Spacing.lg},
  heroDivider: {height: 1, backgroundColor: colors.border, marginBottom: Spacing.lg},
  heroBottom: {flexDirection: 'row', justifyContent: 'space-between'},
  heroStat: {flex: 1},
  heroStatLabel: {fontSize: FontSize.xs2, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4},
  heroStatRow: {flexDirection: 'row', alignItems: 'center', gap: 5},
  heroStatValue: {fontSize: FontSize.lg, fontWeight: '700', color: colors.text},

  // Analytics — horizontal scroll strip; Total Links + Active merged into one card
  analyticsScroller: {marginBottom: Spacing.xl},
  analyticsRow: {gap: Spacing.sm, paddingRight: Spacing.sm},
  analyticsCard: {
    width: 200,
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    // Iridescent tint using accent #d4af37
    // No borders - clean minimal look per requirements
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  analyticsValue: {fontSize: FontSize.lg, fontWeight: '700', color: colors.text,
    // Trend indicator positioned absolute over the value
    // padding left to make room for the trend badge
    paddingLeft: 24},
  analyticsLabel: {fontSize: FontSize.xs2, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  // Trend badge
  trendBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  // Trend up
  trendUp: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    color: Colors.success,
  },
  // Trend down
  trendDown: {
    backgroundColor: 'rgba(248, 113, 113, 0.15)',
    color: Colors.danger,
  },
  // Trend neutral
  trendNeutral: {
    backgroundColor: 'rgba(156, 163, 175, 0.15)',
    color: colors.textMuted,
  },
  // Bar chart
  barsChart: {flexDirection: "row", justifyContent: "space-between", marginBottom: Spacing.xl, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: "rgba(212,175,55,0.2)"},
  barLabel: {fontSize: FontSize.xs2, color: colors.textMuted, textTransform: "uppercase", width: "30%"},
  barTotal: {flexDirection: "row", alignItems: "center", width: "35%"},
  barValue: {fontSize: FontSize.xs, color: colors.text, fontWeight: "600", marginRight: 2},
  barFillTotal: {width: "70%", height: 8, backgroundColor: "rgba(212,175,55,0.8)", borderRadius: 4},
  barFillConversion: {width: "80%", height: 8, backgroundColor: "rgba(34,197,94,0.8)", borderRadius: 4},
  barFillVolume: {width: "65%", height: 8, backgroundColor: "rgba(124,58,237,0.8)", borderRadius: 4},
  analyticsSub: {fontSize: FontSize.xs2, color: Colors.success, fontWeight: '600'},
  releaseErrorBox: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  releaseErrorText: {color: Colors.danger, fontSize: FontSize.sm},

  // Quick actions
  sectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.md},
  quickGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.xl},
  quickTile: {
    width: '47%',
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    // Iridescent tint using accent #d4af37
    // No borders - clean minimal look per requirements
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  quickTileDisabled: {opacity: 0.6, borderColor: colors.borderLight},
  qaIconWrap: {width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.xs},
  qaIconWrapDisabled: {backgroundColor: colors.surfaceHover},
  qaLabel: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, textAlign: 'center'},
  qaDesc: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 1, textAlign: 'center'},

  // Recent transactions
  card: {
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    // Iridescent tint using accent #d4af37
    // No borders - clean minimal look per requirements
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    marginBottom: Spacing.xl,
  },
  cardHeaderRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border},
  cardTitle: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text},
  viewAllText: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600'},
  txnRow: {flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: Spacing.md},
  txnIconWrap: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.infoLight, justifyContent: 'center', alignItems: 'center'},
  txnItemName: {fontSize: FontSize.sm, color: colors.text, fontWeight: '600'},
  txnParty: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 1},
  txnAmountCell: {fontSize: FontSize.sm, fontWeight: '700', color: colors.text},
  txnCta: {flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.accent,
    borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 4, minHeight: 30, marginTop: 2},
  txnCtaText: {color: colors.onAccent, fontSize: FontSize.xs, fontWeight: '700'},
  txnProgressTrack: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: colors.bgSecondary},
  txnProgressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 1},

  // Modal styles
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, marginBottom: Spacing.md},
  // Trust Profile bottom-sheet modal
  trustModalOverlay: {flex: 1, justifyContent: 'flex-end'},
  trustModalBackdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.5)'},
  trustModalSheet: {backgroundColor: colors.surface, borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, padding: Spacing.xl, paddingBottom: Spacing['3xl'], maxHeight: '85%'},
  trustModalHandle: {width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderLight, alignSelf: 'center', marginBottom: Spacing.lg},
  trustModalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, marginBottom: Spacing.md},
  trustModalSection: {marginTop: Spacing.lg},
  trustModalSectionTitle: {fontSize: FontSize.sm, fontWeight: '600', color: colors.textSecondary, marginBottom: Spacing.sm},
  trustModalCloseBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xl, minHeight: 48},
  trustModalCloseText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl, textAlign: 'center'},
  modalDesc: {fontSize: FontSize.sm, color: colors.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  verifySellerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  verifySellerAvatar: {width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center'},
  verifySellerInitial: {fontWeight: '800', fontSize: FontSize['2xl']},
  verifySellerName: {fontSize: FontSize.md, fontWeight: '700'},

  verifySellerTrust: {fontSize: FontSize.xs, color: Colors.success, marginTop: 2},
  verifyItemLabel: {fontSize: FontSize.xs2, fontWeight: '600', textTransform: 'uppercase'},
  verifyItemTitle: {fontSize: FontSize.lg, fontWeight: '700', marginTop: 2},
  verifyItemDesc: {fontSize: FontSize.sm, marginTop: 4, lineHeight: 18},
  verifyAmountLabel: {fontSize: FontSize.sm},
  verifyAmountValue: {fontSize: FontSize.sm, fontWeight: '500'},
  verifyTotalRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs, paddingTop: Spacing.md, borderTopWidth: 1},
  verifyTotalLabel: {fontSize: FontSize.md, fontWeight: '700'},
  verifyTotalValue: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  modalSection: {marginTop: Spacing.lg},
  modalSectionTitle: {fontSize: FontSize.sm, fontWeight: '600', color: colors.textSecondary, marginBottom: Spacing.sm},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: colors.bgSecondary, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center',
    justifyContent: 'center',},
  modalCancelText: {color: colors.textSecondary, fontWeight: '600',
    textAlign: 'center',},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center'},
  modalDoneText: {color: colors.onAccent, fontWeight: '700',
    textAlign: 'center',},
  input: {backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md, minHeight: 100, textAlignVertical: 'top'},
  trustGrid: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md},
  trustCard: {flex: 1, backgroundColor: colors.bg, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: colors.border},
  trustCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 6},
  trustCardLabel: {fontSize: FontSize.xs, color: colors.textMuted},
  trustCardBadge: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  trustCardSub: {fontSize: FontSize.xs, color: colors.textSecondary, marginTop: 2},
  trustCardStat: {fontSize: FontSize.xs2, color: colors.textSecondary, marginTop: 4},
  factorRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border},
  factorIcon: {fontSize: FontSize.md, fontWeight: '700', width: 16, textAlign: 'center'},
  factorLabel: {flex: 1, fontSize: FontSize.sm, color: colors.text},
  factorType: {fontSize: FontSize.xs, fontWeight: '500'},
  emptyHint: {fontSize: FontSize.sm, color: colors.textMuted, textAlign: 'center', paddingVertical: Spacing.md},
  changeRow: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.border},
  changeDate: {fontSize: FontSize.xs2, color: colors.textMuted, minWidth: 45},
  changeLabel: {flex: 1, fontSize: FontSize.sm, color: colors.text},
  appealBtn: {backgroundColor: Colors.warningLight, borderRadius: Radius.pill, minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: 4},
  appealBtnText: {fontSize: FontSize.sm, color: Colors.warning, fontWeight: '700'},
  verifyAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  verifySeller: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text, marginTop: 4},
  verifyDesc: {fontSize: FontSize.sm, color: colors.textSecondary},

  // Map styles
  mapContainer: {padding: Spacing.xl, backgroundColor: Colors.primary},
  mapHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md},
  mapStrip: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  mapItem: {flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(212,175,55,0.08)', borderRadius: Radius.sm, padding: Spacing.sm, minWidth: '45%'},  
  mapDot: {width: 8, height: 8, backgroundColor: Colors.accent, borderRadius: 4, marginRight: Spacing.sm, flexShrink: 0},
  mapLabel: {fontSize: FontSize.xs2, color: colors.text, fontWeight: '600', marginRight: Spacing.sm, flex: 1},
  mapParty: {fontSize: FontSize.xs, color: colors.textMuted},
  mapProgress: {width: '40%', height: 4, backgroundColor: 'rgba(212,175,55,0.3)', borderRadius: 2, marginHorizontal: Spacing.sm},
  mapStatus: {fontSize: FontSize.xs, color: colors.textMuted},

  // Time series styles
  timeSeriesContainer: {padding: Spacing.xl, backgroundColor: Colors.primary},
  timeSeriesTitle: {fontSize: FontSize.md, fontWeight: '600', color: colors.text, marginBottom: Spacing.md},
  timeSeriesWrapper: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md},
  timeSeriesItem: {flexDirection: 'column', alignItems: 'center', textAlign: 'center', minWidth: '30%'},
  timeSeriesLabel: {fontSize: FontSize.xs2, color: colors.textMuted, marginBottom: Spacing.xs, textTransform: 'uppercase'},

  timeSeriesValue: {fontSize: FontSize.xs, color: colors.text, fontWeight: '600'},
  timeSeriesPathTotal: {height: 30, width: 2, backgroundColor: 'rgba(212,175,55,0.8)', marginTop: 4},
  timeSeriesPathConversion: {height: 30, width: 2, backgroundColor: 'rgba(34,197,94,0.8)', marginTop: 4, transform: 'rotate(-90deg)'},
  timeSeriesPathVolume: {height: 30, width: 2, backgroundColor: 'rgba(124,58,237,0.8)', marginTop: 4, transform: 'rotate(-90deg)'},
});
