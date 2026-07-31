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
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function DashboardScreen({navigation}: any) {
  const {user, activeRole, switchRole} = useAuth();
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
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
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

  const handleVerifyLink = async () => {
    if (!verifyLinkToken.trim()) { toast.show('Enter a payment link or token', 'warning'); return; }
    setVerifyingLink(true);
    try {
      const link = await paymentLinkApi.get(verifyLinkToken.trim());
      setVerifiedLink(link);
    } catch {
      toast.show('Invalid payment link', 'error');
    }
    setVerifyingLink(false);
  };

  const handleAcceptLink = async () => {
    if (!verifiedLink) return;
    try {
      await paymentLinkApi.redeem(verifiedLink.token || verifiedLink.id);
      toast.show('Escrow created! You can now proceed to payment.', 'success');
      setShowVerifyModal(false);
      setVerifiedLink(null);
      setVerifyLinkToken('');
      onRefresh();
    } catch {
      toast.show('Failed to accept payment link', 'error');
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
  const fundsInEscrow = txns
    .filter(t => ['AwaitingFunding', 'Funded', 'InProgress', 'Delivered', 'Disputed', 'BuyerAccepted', 'AwaitingBuyerAccept'].includes(t.status))
    .reduce((s, t) => s + (t.amount || 0), 0);
  const isBuyer = activeRole === 'Buyer';
  const trustScore = user?.trustScore || 0;
  const tierLabel = trustScore >= 75 ? 'Strong' : trustScore >= 55 ? 'Good' : trustScore >= 30 ? 'Fair' : 'Developing';
  const tierColor: Record<string, string> = {Strong: 'green', Good: 'teal', Fair: 'yellow', Developing: 'red'};
  const kycStatus = user?.kycStatus || 'Incomplete';
  const trendIcon = trustScore >= 50 ? Icons.TrendingUp : Icons.TrendingDown;

  function parseDescription(desc: string | null | undefined): {category: string | null; text: string} {
    if (!desc) return {category: null, text: '-'};
    const match = desc.match(/^\[([^\]]+)\]\s*(.*)/);
    return match ? {category: match[1], text: match[2]} : {category: null, text: desc};
  }
  function shortId(id: string) { return id ? `${id.substring(0, 8)}...` : '-'; }
  function formatDate(d: string) { return d ? new Date(d).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'}) : '-'; }
  function formatMoney(amount: number, currency = 'NGN') { return `${currency} ${(amount || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`; }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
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

      {/* Role Banner */}
      <View style={styles.roleBanner}>
        <Text style={styles.roleLabel}>Active Role: <Text style={styles.roleLabelStrong}>{activeRole}</Text></Text>
        <Text style={styles.roleHint}>Switch to test the opposite side</Text>
        <TouchableOpacity style={[styles.roleToggle, isBuyer ? styles.roleToggleBuyer : styles.roleToggleSeller]} onPress={handleSwitchRole} activeOpacity={0.8}>
          <Text style={[styles.roleToggleText, isBuyer ? {color: Colors.info} : {color: Colors.success}]}>
            Switch to {isBuyer ? 'Seller' : 'Buyer'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Stats Grid */}
      <View style={styles.statsGrid}>
        <TouchableOpacity style={styles.statCard} onPress={() => setShowTrustModal(true)} activeOpacity={0.7}>
          <View style={styles.statCardHeader}>
            <View style={[styles.statIconWrap, {backgroundColor: tierColor[tierLabel] === 'green' ? Colors.successLight : tierColor[tierLabel] === 'teal' ? Colors.infoLight : tierColor[tierLabel] === 'yellow' ? Colors.warningLight : Colors.dangerLight}]}>
              <Icons.KYC size={16} color={tierColor[tierLabel] === 'green' ? Colors.success : tierColor[tierLabel] === 'teal' ? Colors.info : tierColor[tierLabel] === 'yellow' ? Colors.warning : Colors.danger} />
            </View>
            <Text style={styles.statLabel}>Trust Score</Text>
          </View>
          <Text style={[styles.statValue, {color: tierColor[tierLabel] === 'green' ? Colors.success : tierColor[tierLabel] === 'teal' ? Colors.info : tierColor[tierLabel] === 'yellow' ? Colors.warning : Colors.danger}]}>
            {tierLabel}
          </Text>
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
            {trendIcon({size: 14, color: trustScore >= 50 ? Colors.success : Colors.danger})}
          </View>
        </TouchableOpacity>

        <View style={styles.statCard}>
          <View style={styles.statCardHeader}>
            <View style={[styles.statIconWrap, {backgroundColor: Colors.escrowLight}]}>
              <Icons.Lock size={16} color={Colors.escrow} />
            </View>
            <Text style={styles.statLabel}>Funds in Escrow</Text>
          </View>
          <Text style={[styles.statValue, {color: Colors.escrow}]}>{formatMoney(fundsInEscrow)}</Text>
          <Text style={styles.statSub}>{activeTxns.length} active escrow(s)</Text>
        </View>

        <TouchableOpacity style={styles.statCard} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
          <View style={styles.statCardHeader}>
            <View style={[styles.statIconWrap, {backgroundColor: Colors.infoLight}]}>
              <Icons.Transactions size={16} color={Colors.info} />
            </View>
            <Text style={styles.statLabel}>Total Transactions</Text>
          </View>
          <Text style={[styles.statValue, {color: Colors.info}]}>{txns.length}</Text>
          <Text style={styles.statSub}>{activeTxns.length} active · Click to view</Text>
        </TouchableOpacity>

        {kycStatus !== 'Verified' && (
          <TouchableOpacity style={styles.statCard} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
            <View style={styles.statCardHeader}>
              <View style={[styles.statIconWrap, {backgroundColor: kycStatus === 'Rejected' ? Colors.dangerLight : Colors.warningLight}]}>
                <Icons.Shield size={16} color={kycStatus === 'Rejected' ? Colors.danger : Colors.warning} />
              </View>
              <Text style={styles.statLabel}>KYC Status</Text>
            </View>
            <Text style={[styles.statValue, {color: kycStatus === 'Rejected' ? Colors.danger : Colors.warning}]}>
              {kycStatus === 'Pending' ? 'Pending' : kycStatus === 'Rejected' ? 'Rejected' : 'Incomplete'}
            </Text>
            <Text style={styles.statSub}>{kycStatus === 'Pending' ? 'Under review' : 'Complete verification'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Quick Actions */}
      <View style={styles.quickActions}>
        {isBuyer ? (
          <>
            <TouchableOpacity style={styles.quickAction} onPress={() => setShowVerifyModal(true)} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.infoLight}]}><Icons.PaymentLinks size={18} color={Colors.info} /></View>
              <View style={{flex: 1}}>
                <Text style={styles.qaLabel}>Verify Payment Link</Text>
                <Text style={styles.qaDesc}>Paste a seller link to accept</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickAction} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Eye size={18} color={Colors.success} /></View>
              <View style={{flex: 1}}>
                <Text style={styles.qaLabel}>My Transactions</Text>
                <Text style={styles.qaDesc}>View your escrows</Text>
              </View>
            </TouchableOpacity>
            {!user?.escrowId && (
              <TouchableOpacity style={styles.quickAction} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={18} color={Colors.warning} /></View>
                <View style={{flex: 1}}>
                  <Text style={styles.qaLabel}>Complete KYC</Text>
                  <Text style={styles.qaDesc}>Verify your identity</Text>
                </View>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.quickAction} onPress={() => navigation.navigate('More', {screen: 'PaymentLinks'})} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.escrowLight}]}><Icons.PaymentLinks size={18} color={Colors.escrow} /></View>
              <View style={{flex: 1}}>
                <Text style={styles.qaLabel}>New Escrow</Text>
                <Text style={styles.qaDesc}>Create a payment link</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickAction} onPress={() => navigation.navigate('Transactions')} activeOpacity={0.7}>
              <View style={[styles.qaIconWrap, {backgroundColor: Colors.successLight}]}><Icons.Transactions size={18} color={Colors.success} /></View>
              <View style={{flex: 1}}>
                <Text style={styles.qaLabel}>Transactions</Text>
                <Text style={styles.qaDesc}>View your escrows</Text>
              </View>
            </TouchableOpacity>
            {!user?.escrowId && (
              <TouchableOpacity style={styles.quickAction} onPress={() => navigation.navigate('More', {screen: 'Kyc'})} activeOpacity={0.7}>
                <View style={[styles.qaIconWrap, {backgroundColor: Colors.warningLight}]}><Icons.Shield size={18} color={Colors.warning} /></View>
                <View style={{flex: 1}}>
                  <Text style={styles.qaLabel}>Complete KYC</Text>
                  <Text style={styles.qaDesc}>Verify your identity</Text>
                </View>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Active Transactions */}
      {activeTxns.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Active Transactions</Text>
          {activeTxns.slice(0, 5).map(t => {
            const dp = parseDescription(t.description);
            const itemText = dp.text || shortId(t.id);
            const sellerName = (t as any).sellerName || (t as any).sellerUsername || shortId(t.sellerId);
            return (
              <TouchableOpacity key={t.id} style={styles.txnRow}
                onPress={() => navigation.navigate('Transactions', {screen: 'TransactionDetail', params: {id: t.id}})}>
                <View style={{flex: 1}}>
                  <Text style={styles.txnItemName}>{itemText}</Text>
                </View>
                <Text style={styles.txnSeller}>{sellerName}</Text>
                <Text style={styles.txnDateCell}>{formatDate(t.createdAt)}</Text>
                <StatusBadge status={t.status} size="sm" />
                <Text style={styles.txnAmountCell}>{formatMoney(t.amount)}</Text>
              </TouchableOpacity>
            );
          })}
          {activeTxns.length > 5 && (
            <TouchableOpacity style={styles.viewAllRow} onPress={() => navigation.navigate('Transactions')}>
              <Text style={styles.viewAllText}>View all {activeTxns.length} active transactions</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Empty states */}
      {txns.length === 0 && !isBuyer && (
        <EmptyState icon="" title="No escrows yet"
          message="Create your first escrow transaction or payment link to get started."
          actionLabel="New Escrow" onAction={() => navigation.navigate('More', {screen: 'PaymentLinks'})} />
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
                    <View style={styles.trustCardHeader}><Icons.Users size={14} color={Colors.light.textMuted} /><Text style={styles.trustCardLabel}>Experience</Text></View>
                    <View style={{marginTop: 4}}>
                      <Text style={styles.trustCardBadge}>{trustDetail.experienceLevel}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.experienceLabel}</Text>
                    <Text style={styles.trustCardStat}>{trustDetail.totalCompletedTransactions} completed transactions</Text>
                  </View>
                  <View style={styles.trustCard}>
                    <View style={styles.trustCardHeader}><Icons.Shield size={14} color={Colors.light.textMuted} /><Text style={styles.trustCardLabel}>Standing</Text></View>
                    <View style={{marginTop: 4}}>
                      <Text style={styles.trustCardBadge}>{trustDetail.standingTier}</Text>
                    </View>
                    <Text style={styles.trustCardSub}>{trustDetail.standingLabel}</Text>
                    <View style={{flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4}}>
                      {trustDetail.trend === 'Improving' ? <Icons.TrendingUp size={12} color={Colors.success} /> : trustDetail.trend === 'Declining' ? <Icons.TrendingDown size={12} color={Colors.danger} /> : null}
                      <Text style={[styles.trustCardStat, {color: trustDetail.trend === 'Improving' ? Colors.success : trustDetail.trend === 'Declining' ? Colors.danger : Colors.light.textSecondary}]}>
                        Trend: {trustDetail.trend}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>Factors</Text>
                  {trustDetail.factors.length > 0 ? trustDetail.factors.map((f, i) => (
                    <View key={i} style={styles.factorRow}>
                      <Text style={[styles.factorIcon, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : Colors.light.textMuted}]}>
                        {f.direction === 'POSITIVE' ? '+' : f.direction === 'NEGATIVE' ? '−' : '—'}
                      </Text>
                      <Text style={styles.factorLabel}>{f.label}</Text>
                      <Text style={[styles.factorType, {color: f.direction === 'POSITIVE' ? Colors.success : f.direction === 'NEGATIVE' ? Colors.danger : Colors.light.textMuted}]}>{f.type}</Text>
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
                        <TouchableOpacity style={styles.appealBtn} onPress={() => { setAppealEventId(c.eventId); setShowAppealModal(true); setShowTrustModal(false); }}>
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
                <View style={{marginBottom: Spacing.md}}>
                  <Text style={styles.verifyAmount}>{formatMoney(verifiedLink.totalPrice || verifiedLink.amount)}</Text>
                  <Text style={styles.verifySeller}>{verifiedLink.sellerName || verifiedLink.sellerId}</Text>
                </View>
                <Text style={styles.verifyDesc}>{verifiedLink.description}</Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => { setShowVerifyModal(false); setVerifiedLink(null); setVerifyLinkToken(''); }}>
                    <Text style={styles.modalCancelText}>Reject</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalDoneBtn} onPress={handleAcceptLink}>
                    <Text style={styles.modalDoneText}>Accept & Create Escrow</Text>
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
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  kycBanner: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)', borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.lg, gap: Spacing.sm},
  kycBannerIconWrap: {width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(245,158,11,0.15)', justifyContent: 'center', alignItems: 'center'},
  kycBannerTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.warning},
  kycBannerText: {fontSize: 11, color: Colors.light.textSecondary, marginTop: 1},
  roleBanner: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.xl, paddingVertical: Spacing.sm},
  roleLabel: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
  roleLabelStrong: {fontWeight: '700', color: Colors.light.text},
  roleHint: {fontSize: 11, color: Colors.light.textMuted, flex: 1},
  roleToggle: {paddingHorizontal: Spacing.lg, paddingVertical: 6, borderRadius: Radius.pill, borderWidth: 1.5, borderColor: 'transparent'},
  roleToggleBuyer: {borderColor: 'rgba(96,165,250,0.4)', backgroundColor: 'rgba(96,165,250,0.1)'},
  roleToggleSeller: {borderColor: 'rgba(34,197,94,0.4)', backgroundColor: 'rgba(34,197,94,0.1)'},
  roleToggleText: {fontSize: FontSize.sm, fontWeight: '600'},
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl},
  statCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, padding: Spacing.lg, width: '47%'},
  statCardHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm},
  statIconWrap: {width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center'},
  statLabel: {fontSize: FontSize.xs, color: Colors.light.textMuted, fontWeight: '500'},
  statValue: {fontSize: FontSize['2xl'], fontWeight: '700', marginTop: 2},
  statSub: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: 4},
  quickActions: {gap: Spacing.sm, marginBottom: Spacing.xl},
  quickAction: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, padding: Spacing.lg, gap: Spacing.md},
  qaIconWrap: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center'},
  qaLabel: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text},
  qaDesc: {fontSize: FontSize.xs, color: Colors.light.textSecondary, marginTop: 1},
  card: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.xl},
  cardTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text, padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  txnRow: {flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.dark.border, gap: Spacing.sm},
  txnItemName: {fontSize: FontSize.sm, color: Colors.light.text, fontWeight: '500'},
  txnSeller: {fontSize: FontSize.xs, color: Colors.light.text},
  txnDateCell: {fontSize: 11, color: Colors.light.textMuted, minWidth: 80},
  txnAmountCell: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.light.text, minWidth: 80, textAlign: 'right'},
  viewAllRow: {padding: Spacing.md, alignItems: 'center'},
  viewAllText: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '500'},
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: Colors.dark.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.dark.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.md},
  modalDesc: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  modalSection: {marginTop: Spacing.lg},
  modalSectionTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.light.textSecondary, marginBottom: Spacing.sm},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: Colors.dark.bgSecondary, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center'},
  modalCancelText: {color: Colors.light.textSecondary, fontWeight: '600'},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', justifyContent: 'center'},
  modalDoneText: {color: '#000', fontWeight: '700'},
  input: {backgroundColor: '#000', borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md, minHeight: 100, textAlignVertical: 'top'},
  trustGrid: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md},
  trustCard: {flex: 1, backgroundColor: '#000', borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: Colors.dark.border},
  trustCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 6},
  trustCardLabel: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  trustCardBadge: {fontSize: FontSize.md, fontWeight: '700', color: Colors.light.text},
  trustCardSub: {fontSize: FontSize.xs, color: Colors.light.textSecondary, marginTop: 2},
  trustCardStat: {fontSize: 11, color: Colors.light.textSecondary, marginTop: 4},
  factorRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  factorIcon: {fontSize: FontSize.md, fontWeight: '700', width: 16, textAlign: 'center'},
  factorLabel: {flex: 1, fontSize: FontSize.sm, color: Colors.light.text},
  factorType: {fontSize: FontSize.xs, fontWeight: '500'},
  emptyHint: {fontSize: FontSize.sm, color: Colors.light.textMuted, textAlign: 'center', paddingVertical: Spacing.md},
  changeRow: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  changeDate: {fontSize: 11, color: Colors.light.textMuted, minWidth: 45},
  changeLabel: {flex: 1, fontSize: FontSize.sm, color: Colors.light.text},
  appealBtn: {backgroundColor: Colors.warningLight, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3},
  appealBtnText: {fontSize: FontSize.xs, color: Colors.warning, fontWeight: '600'},
  verifyAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  verifySeller: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text, marginTop: 4},
  verifyDesc: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
});
