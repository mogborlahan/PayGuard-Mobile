import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {escrowApi} from '../../api/escrow';
import {trustScoreApi, scoreAppealApi} from '../../api/trustScore';
import {paymentLinkApi} from '../../api/paymentLink';
import {TransactionResult, TrustScoreSelfViewResponse} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {Icons} from '../../icons';
import {resetMoreStackTo} from '../../navigation/resetMoreStack';
import {progressFor} from '../../utils/transaction';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

function tierMeta(score: number): {label: string; color: string; light: string} {
  if (score >= 75) return {label: 'Strong', color: '#22c55e', light: 'rgba(34,197,94,0.10)'};
  if (score >= 55) return {label: 'Good', color: '#14b8a6', light: 'rgba(20,184,166,0.10)'};
  if (score >= 30) return {label: 'Fair', color: '#f59e0b', light: 'rgba(245,158,11,0.10)'};
  return {label: 'Developing', color: '#f87171', light: 'rgba(248,113,113,0.10)'};
}

export default function DashboardScreen({navigation}: any) {
  const {user, activeRole, switchRole, refreshProfile} = useAuth();
  const toast = useToast();
  const [recentTxns, setRecentTxns] = useState<TransactionResult[]>([]);
  const [trustDetail, setTrustDetail] = useState<TrustScoreSelfViewResponse | null>(null);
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

  const loadData = useCallback(async () => {
    try {
      const [txns, trustFull] = await Promise.all([
        escrowApi.list(),
        trustScoreApi.getMyTrustScore().catch(() => null),
      ]);
      if (mountedRef.current) {
        setTrustDetail(trustFull);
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
      try { await loadData(); } finally { if (mountedRef.current) setLoading(false); }
      // Pull the freshest profile so KYC status / escrow IDs show correctly
      await refreshProfile();
    })();
    return () => { mountedRef.current = false; };
  }, [loadData, refreshProfile]);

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

  if (loading) return <SkeletonLoader />;

  const txns = Array.isArray(recentTxns) ? recentTxns : [];
  const activeTxns = txns.filter(t => !['Released', 'Cancelled', 'Refunded', 'Closed'].includes(t.status));
  // Only count funds actually held in escrow — never pre-funding statuses
  // (AwaitingFunding / BuyerAccepted / AwaitingBuyerAccept) for either party.
  const fundsInEscrow = txns
    .filter(t => ['Funded', 'InProgress', 'Delivered', 'Disputed'].includes(t.status))
    .reduce((s, t) => s + (t.amount || 0), 0);
  const isBuyer = activeRole === 'Buyer';
  const trustScore = user?.trustScore || 0;
  const tier = tierMeta(trustScore);
  const kycStatus = user?.kycStatus || 'Incomplete';
  const trendIcon = trustScore >= 50 ? Icons.TrendingUp : Icons.TrendingDown;
  const initials = ((user?.firstName?.[0] || '') + (user?.lastName?.[0] || '')).toUpperCase() || 'U';

  function shortId(id: string) { return id ? `${id.substring(0, 8)}...` : '-'; }
  function formatDate(d: string) { return d ? new Date(d).toLocaleDateString('en-US', {month: 'short', day: 'numeric'}) : '-'; }
  function formatMoney(amount: number, currency = 'NGN') { return `${currency} ${(amount || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`; }

  // Primary next action per role + status — the dashboard row CTA answers
  // "what do I do now?" (design-review recommendation). Focus param opens the
  // matching form on the detail screen.
  function nextActionFor(t: TransactionResult, buyerView: boolean): {label: string; focus?: string} | null {
    const s = t.status;
    if (buyerView) {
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

      {/* KYC Banner */}
      {['NotSubmitted', 'Not Submitted', 'Incomplete', undefined].includes(user?.kycStatus) && (
        <TouchableOpacity style={styles.kycBanner} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.8}>
          <View style={styles.kycBannerIconWrap}><Icons.Shield size={16} color={Colors.warning} /></View>
          <View style={{flex: 1}}>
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
          <View style={styles.heroBadge}>
            <Icons.Shield size={11} color={Colors.accent} />
            <Text style={styles.heroBadgeText}>{activeTxns.length} active</Text>
          </View>
        </View>
        <Text style={styles.heroAmount}>{formatMoney(fundsInEscrow)}</Text>
        <Text style={styles.heroMicrocopy}>Held securely with our licensed banking partners</Text>
        <View style={styles.heroDivider} />
        <View style={styles.heroBottom}>
          <TouchableOpacity style={styles.heroStat} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
            <Text style={styles.heroStatLabel}>Trust Standing</Text>
            <View style={styles.heroStatRow}>
              <Text style={[styles.heroStatValue, {color: tier.color}]}>{trustDetail?.standingTier || tier.label}</Text>
              {trendIcon({size: 13, color: trustScore >= 50 ? Colors.success : Colors.danger})}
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
                : Colors.dark.textMuted,
            }]}>
              {kycStatus === 'Verified' ? 'Verified'
                : kycStatus === 'Rejected' ? 'Rejected'
                : kycStatus === 'Pending' ? 'Pending'
                : 'Incomplete'}
            </Text>
          </View>
        </View>
      </View>

      {/* Active Transactions — the user's entire active transaction list */}
      {activeTxns.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Active Transactions</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <Text style={styles.viewAllText}>View all</Text>
            </TouchableOpacity>
          </View>
          {activeTxns.map(t => {
            const otherParty = isBuyer ? (t as any).sellerName : (t as any).buyerName;
            const partyName = otherParty || shortId(isBuyer ? (t as any).sellerId : (t as any).buyerId);
            const action = nextActionFor(t, isBuyer);
            const txnProgress = progressFor(t.status);
            const openDetail = (focusAction?: string) =>
              navigation.navigate('Transactions', {screen: 'TransactionDetail', params: {id: t.id, focusAction}});
            return (
              <TouchableOpacity key={t.id} style={styles.txnRow}
                onPress={() => openDetail()}>
                <View style={styles.txnIconWrap}>
                  <Icons.Transactions size={16} color={Colors.info} />
                </View>
                <View style={{flex: 1}}>
                  <Text style={styles.txnItemName} numberOfLines={1}>{t.description || shortId(t.reference)}</Text>
                  <Text style={styles.txnParty}>{partyName} · {formatDate(t.createdAt)}</Text>
                </View>
                <View style={{alignItems: 'flex-end', gap: 4}}>
                  <Text style={styles.txnAmountCell}>{formatMoney(t.amount)}</Text>
                  <StatusBadge status={t.status} size="sm" />
                  {action && (
                    <TouchableOpacity
                      style={styles.txnCta}
                      activeOpacity={0.8}
                      onPress={() => openDetail(action.focus)}>
                      <Text style={styles.txnCtaText}>{action.label}</Text>
                      <Icons.ChevronRight size={12} color="#000" />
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

      {/* Quick Actions */}
      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.quickGrid}>
        {isBuyer ? (
          <>
            <TouchableOpacity style={styles.quickTile} onPress={() => setShowVerifyModal(true)} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.infoLight}]}><Icons.PaymentLinks size={20} color={Colors.info} /></View>
              <Text style={styles.qaLabel}>Verify Link</Text>
              <Text style={styles.qaDesc}>Accept a seller link</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Transactions size={20} color={Colors.success} /></View>
              <Text style={styles.qaLabel}>Transactions</Text>
              <Text style={styles.qaDesc}>View your escrows</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => resetMoreStackTo(navigation, 'PaymentLinks')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.escrowLight}]}><Icons.PaymentLinks size={20} color={Colors.escrow} /></View>
              <Text style={styles.qaLabel}>Payment Links</Text>
              <Text style={styles.qaDesc}>Browse items</Text>
            </TouchableOpacity>
            {!user?.kycEscrowId ? (
              <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={20} color={Colors.warning} /></View>
                <Text style={styles.qaLabel}>Complete KYC</Text>
                <Text style={styles.qaDesc}>Verify your identity</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.quickTile} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: tier.light}]}><Icons.KYC size={20} color={tier.color} /></View>
                <Text style={styles.qaLabel}>Trust Profile</Text>
                <Text style={styles.qaDesc}>{trustDetail?.experienceLabel || 'View standing'}</Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.quickTile} onPress={() => resetMoreStackTo(navigation, 'PaymentLinks')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.escrowLight}]}><Icons.PaymentLinks size={20} color={Colors.escrow} /></View>
              <Text style={styles.qaLabel}>New Escrow</Text>
              <Text style={styles.qaDesc}>Create a payment link</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Transactions size={20} color={Colors.success} /></View>
              <Text style={styles.qaLabel}>Transactions</Text>
              <Text style={styles.qaDesc}>View your escrows</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickTile} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: tier.light}]}><Icons.KYC size={20} color={tier.color} /></View>
              <Text style={styles.qaLabel}>Trust Profile</Text>
              <Text style={styles.qaDesc}>{trustDetail?.experienceLabel || 'View standing'}</Text>
            </TouchableOpacity>
            {!user?.kycEscrowId ? (
              <TouchableOpacity style={styles.quickTile} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={20} color={Colors.warning} /></View>
                <Text style={styles.qaLabel}>Complete KYC</Text>
                <Text style={styles.qaDesc}>Verify your identity</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.quickTile} onPress={() => resetMoreStackTo(navigation, 'CreatePaymentLink')} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.infoLight}]}><Icons.PlusCircle size={20} color={Colors.info} /></View>
                <Text style={styles.qaLabel}>Generate Link</Text>
                <Text style={styles.qaDesc}>Create a payment link</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Empty states */}
      {txns.length === 0 && !isBuyer && (
        <EmptyState icon="" title="No escrows yet"
          message="Create your first escrow transaction or payment link to get started."
          actionLabel="New Escrow" onAction={() => resetMoreStackTo(navigation, 'PaymentLinks')} />
      )}
      {txns.length === 0 && isBuyer && (
        <EmptyState icon="" title="No transactions yet"
          message="Ask a seller for their payment link, or paste one below to get started."
          actionLabel="Paste Payment Link" onAction={() => setShowVerifyModal(true)} />
      )}

      {/* Trust Score Modal */}
      <Modal visible={showTrustModal} transparent animationType="fade" onRequestClose={() => setShowTrustModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowTrustModal(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Trust Score</Text>
            {trustDetail ? (
              <>
                <View style={styles.trustGrid}>
                  <View style={styles.trustCard}>
                    <View style={styles.trustCardHeader}><Icons.Users size={14} color={Colors.dark.textMuted} /><Text style={styles.trustCardLabel}>Experience</Text></View>
                    <View style={{marginTop: 4}}>
                      <Text style={styles.trustCardBadge}>{trustDetail.experienceLevel}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.experienceLabel}</Text>
                    <Text style={styles.trustCardStat}>{trustDetail.totalCompletedTransactions} completed transactions</Text>
                  </View>
                  <View style={styles.trustCard}>
                    <View style={styles.trustCardHeader}><Icons.Shield size={14} color={Colors.dark.textMuted} /><Text style={styles.trustCardLabel}>Standing</Text></View>
                    <View style={{marginTop: 4}}>
                      <Text style={styles.trustCardBadge}>{trustDetail.standingTier}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.standingLabel}</Text>
                    <View style={{flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4}}>
                      {trustDetail.trend === 'Improving' ? <Icons.TrendingUp size={12} color={Colors.success} /> : trustDetail.trend === 'Declining' ? <Icons.TrendingDown size={12} color={Colors.danger} /> : null}
                      <Text style={[styles.trustCardStat, {color: trustDetail.trend === 'Improving' ? Colors.success : trustDetail.trend === 'Declining' ? Colors.danger : Colors.dark.textSecondary}]}>
                        Trend: {trustDetail.trend}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>Factors</Text>
                  {trustDetail.factors.length > 0 ? trustDetail.factors.map((f, i) => (
                    <View key={i} style={styles.factorRow}>
                      <Text style={[styles.factorIcon, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : Colors.dark.textMuted}]}>
                        {f.direction === 'POSITIVE' ? '+' : f.direction === 'NEGATIVE' ? '−' : '—'}
                      </Text>
                      <Text style={styles.factorLabel}>{f.label}</Text>
                      <Text style={[styles.factorType, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : Colors.dark.textMuted}]}>{f.type}</Text>
                    </View>
                  )) : <Text style={styles.emptyHint}>Not enough history yet</Text>}
                </View>
                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>Recent Changes</Text>
                  {trustDetail.recentChanges.length > 0 ? trustDetail.recentChanges.map((c, i) => (
                    <View key={i} style={styles.changeRow}>
                      <Text style={{color: c.direction === 'UP' ? Colors.success : Colors.danger, fontSize: 10}}>{c.direction === 'UP' ? '▲' : '▼'}</Text>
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
                <TouchableOpacity style={styles.modalDoneBtn} onPress={() => setShowTrustModal(false)}>
                  <Text style={styles.modalDoneText}>Close</Text>
                </TouchableOpacity>
              </>
            ) : (
              <ActivityIndicator color={Colors.accent} style={{marginVertical: 40}} />
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Score Appeal Modal */}
      <Modal visible={showAppealModal} transparent animationType="fade" onRequestClose={() => setShowAppealModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowAppealModal(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Appeal Score Change</Text>
            <Text style={styles.modalDesc}>Provide a reason for appealing this score change. An admin will review your request.</Text>
            <TextInput style={styles.input} value={appealText} onChangeText={setAppealText} placeholder="Explain why you believe this score change was incorrect..." placeholderTextColor={Colors.dark.textMuted} multiline numberOfLines={4} textAlignVertical="top" />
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
      <Modal visible={showVerifyModal} transparent animationType="fade" onRequestClose={() => { setShowVerifyModal(false); setVerifiedLink(null); setVerifyLinkToken(''); }}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => { setShowVerifyModal(false); setVerifiedLink(null); setVerifyLinkToken(''); }}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Verify Payment Link</Text>
            {!verifiedLink ? (
              <>
                <Text style={styles.modalDesc}>Paste the seller's payment link or token below to view the item details and accept the transaction.</Text>
                <TextInput style={styles.input} value={verifyLinkToken} onChangeText={setVerifyLinkToken} placeholder="Paste the full URL or token here..." placeholderTextColor={Colors.dark.textMuted} autoCapitalize="none" />
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => { setShowVerifyModal(false); setVerifyLinkToken(''); }}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalDoneBtn} onPress={handleVerifyLink} disabled={verifyingLink}>
                    {verifyingLink ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.modalDoneText}>Verify & View</Text>}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalDesc}>Review the transaction details before accepting.</Text>

                {/* Seller */}
                <View style={{flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md}}>
                  <View style={{width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.accent,
                    justifyContent: 'center', alignItems: 'center'}}>
                    <Text style={{color: '#000', fontWeight: '800', fontSize: 18}}>
                      {(verifiedLink.sellerName || 'S').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{flex: 1}}>
                    <Text style={{fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text}} numberOfLines={1}>
                      {verifiedLink.sellerName || 'Verified Seller'}
                    </Text>
                    <Text style={{fontSize: FontSize.xs, color: Colors.success, marginTop: 2}}>
                      {verifiedLink.sellerTrustScore != null
                        ? `Trust score: ${verifiedLink.sellerTrustScore.toFixed(0)}`
                        : 'Verified seller'}
                    </Text>
                  </View>
                </View>

                {/* Item */}
                <View style={{marginBottom: Spacing.md}}>
                  <Text style={{fontSize: 10, color: Colors.dark.textMuted, fontWeight: '600', textTransform: 'uppercase'}}>
                    {verifiedLink.category}
                  </Text>
                  <Text style={{fontSize: FontSize.lg, fontWeight: '700', color: Colors.dark.text, marginTop: 2}}>
                    {verifiedLink.description}
                  </Text>
                  {verifiedLink.detailedDescription ? (
                    <Text style={{fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginTop: 4, lineHeight: 18}}>
                      {verifiedLink.detailedDescription}
                    </Text>
                  ) : null}
                </View>

                {/* Amounts */}
                <View style={{flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5}}>
                  <Text style={{fontSize: FontSize.sm, color: Colors.dark.textSecondary}}>Item amount</Text>
                  <Text style={{fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500'}}>
                    {formatMoney(verifiedLink.escrowAmount || verifiedLink.totalPrice)}
                  </Text>
                </View>
                {(verifiedLink.deliveryFee || 0) > 0 && (
                  <View style={{flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5}}>
                    <Text style={{fontSize: FontSize.sm, color: Colors.dark.textSecondary}}>Delivery fee</Text>
                    <Text style={{fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500'}}>
                      {formatMoney(verifiedLink.deliveryFee)}
                    </Text>
                  </View>
                )}
                <View style={{flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5}}>
                  <Text style={{fontSize: FontSize.sm, color: Colors.dark.textSecondary}}>Platform fee (1%)</Text>
                  <Text style={{fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500'}}>
                    {formatMoney(verifiedLink.buyerFee)}
                  </Text>
                </View>
                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                  marginTop: Spacing.xs, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.dark.border}}>
                  <Text style={{fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text}}>Total</Text>
                  <Text style={{fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent}}>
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.lg},
  headerLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  avatar: {width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: '#000', fontWeight: '800', fontSize: 18},
  greeting: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  userName: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  rolePill: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md, paddingVertical: 6, minHeight: 44, borderRadius: Radius.pill, borderWidth: 1.5},
  rolePillBuyer: {borderColor: 'rgba(96,165,250,0.4)', backgroundColor: 'rgba(96,165,250,0.10)'},
  rolePillSeller: {borderColor: 'rgba(34,197,94,0.4)', backgroundColor: 'rgba(34,197,94,0.10)'},
  rolePillText: {fontSize: FontSize.sm, fontWeight: '700'},

  // KYC banner
  kycBanner: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)', borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.lg, gap: Spacing.sm},
  kycBannerIconWrap: {width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(245,158,11,0.15)', justifyContent: 'center', alignItems: 'center'},
  kycBannerTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.warning},
  kycBannerText: {fontSize: 11, color: Colors.dark.textSecondary, marginTop: 1},

  // Hero escrow card
  heroCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.xl, overflow: 'hidden'},
  heroGlow: {position: 'absolute', top: -60, right: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(212,175,55,0.08)'},
  heroTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm},
  heroLabel: {fontSize: FontSize.xs, color: Colors.dark.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5},
  heroBadge: {flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.accentLight, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4},
  heroBadgeText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '700'},
  heroAmount: {fontSize: 32, fontWeight: '800', color: Colors.dark.text, letterSpacing: -0.5, marginBottom: 2},
  heroMicrocopy: {fontSize: 11, color: Colors.dark.textMuted, marginBottom: Spacing.lg},
  heroDivider: {height: 1, backgroundColor: Colors.dark.border, marginBottom: Spacing.lg},
  heroBottom: {flexDirection: 'row', justifyContent: 'space-between'},
  heroStat: {flex: 1},
  heroStatLabel: {fontSize: 10, color: Colors.dark.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4},
  heroStatRow: {flexDirection: 'row', alignItems: 'center', gap: 5},
  heroStatValue: {fontSize: FontSize.lg, fontWeight: '700', color: Colors.dark.text},

  // Quick actions
  sectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.dark.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.md},
  quickGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl},
  quickTile: {width: '47%', backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, padding: Spacing.lg, gap: 4},
  qaIconWrap: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.sm},
  qaLabel: {fontSize: FontSize.md, fontWeight: '600', color: Colors.dark.text},
  qaDesc: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 1},

  // Recent transactions
  card: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.xl},
  cardHeaderRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  cardTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text},
  viewAllText: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600'},
  txnRow: {flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.dark.border, gap: Spacing.md},
  txnIconWrap: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.infoLight, justifyContent: 'center', alignItems: 'center'},
  txnItemName: {fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '600'},
  txnParty: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 1},
  txnAmountCell: {fontSize: FontSize.sm, fontWeight: '700', color: Colors.dark.text},
  txnCta: {flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.accent,
    borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 8, minHeight: 48, marginTop: 2},
  txnCtaText: {color: '#000', fontSize: 12, fontWeight: '700'},
  txnProgressTrack: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: Colors.dark.bgSecondary},
  txnProgressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 1},

  // Modal styles
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: Colors.dark.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.dark.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text, marginBottom: Spacing.md},
  modalDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  modalSection: {marginTop: Spacing.lg},
  modalSectionTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.textSecondary, marginBottom: Spacing.sm},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: Colors.dark.bgSecondary, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center'},
  modalCancelText: {color: Colors.dark.textSecondary, fontWeight: '600'},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center'},
  modalDoneText: {color: '#000', fontWeight: '700'},
  input: {backgroundColor: Colors.dark.bg, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md, minHeight: 100, textAlignVertical: 'top'},
  trustGrid: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md},
  trustCard: {flex: 1, backgroundColor: Colors.dark.bg, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: Colors.dark.border},
  trustCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 6},
  trustCardLabel: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  trustCardBadge: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  trustCardSub: {fontSize: FontSize.xs, color: Colors.dark.textSecondary, marginTop: 2},
  trustCardStat: {fontSize: 11, color: Colors.dark.textSecondary, marginTop: 4},
  factorRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  factorIcon: {fontSize: FontSize.md, fontWeight: '700', width: 16, textAlign: 'center'},
  factorLabel: {flex: 1, fontSize: FontSize.sm, color: Colors.dark.text},
  factorType: {fontSize: FontSize.xs, fontWeight: '500'},
  emptyHint: {fontSize: FontSize.sm, color: Colors.dark.textMuted, textAlign: 'center', paddingVertical: Spacing.md},
  changeRow: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  changeDate: {fontSize: 11, color: Colors.dark.textMuted, minWidth: 45},
  changeLabel: {flex: 1, fontSize: FontSize.sm, color: Colors.dark.text},
  appealBtn: {backgroundColor: Colors.warningLight, borderRadius: Radius.pill, minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: 4},
  appealBtnText: {fontSize: FontSize.sm, color: Colors.warning, fontWeight: '700'},
  verifyAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  verifySeller: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text, marginTop: 4},
  verifyDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary},
});
