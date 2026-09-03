import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, TextInput, Modal, Share,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useNotice} from '../../context/NoticeContext';
import {isKycVerified} from '../../utils/kyc';
import {paymentLinkApi} from '../../api/paymentLink';
import {PaymentLinkResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

function parseDescription(desc?: string): {category?: string; text: string} {
  if (!desc) return {text: '-'};
  const parts = desc.split(' - ');
  if (parts.length >= 2 && parts[0].includes(':')) {
    return {category: parts[0].replace(':', '').trim(), text: parts.slice(1).join(' - ')};
  }
  return {text: desc};
}

function statusColor(s?: string): string {
  if (s === 'Active' || s === 'Paid') return Colors.success;
  if (s === 'Pending') return Colors.warning;
  if (s === 'Expired' || s === 'Cancelled') return Colors.danger;
  return Colors.dark.textMuted;
}

function statusLabel(s?: string): string {
  return s || 'Unknown';
}

function formatAmount(v?: number): string {
  return v ? `₦${v.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : '₦0.00';
}

function formatDate(d?: string): string {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'});
}

export default function PaymentLinksScreen({navigation}: any) {
  const {user, activeRole} = useAuth();
  const toast = useToast();
  const notice = useNotice();

  const [links, setLinks] = useState<PaymentLinkResult[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  // For buyer: show verification UI instead
  const [showVerifyInput, setShowVerifyInput] = useState(false);
  const [verifyInput, setVerifyInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifiedLink, setVerifiedLink] = useState<PaymentLinkResult | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const isKycOk = !!user?.kycEscrowId;
  const isSeller = activeRole === 'Seller';
  const escrowKycOk = isKycVerified(user);

  const load = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([
        paymentLinkApi.list().catch(() => []),
        paymentLinkApi.getAnalytics().catch(() => null),
      ]);
      if (mountedRef.current) {
        setLinks(Array.isArray(l) ? l : []);
        setAnalytics(a);
      }
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try { await load(); } finally { if (mountedRef.current) setLoading(false); }
    })();
    return () => { mountedRef.current = false; };
  }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const handleShare = useCallback(async (url: string, desc: string) => {
    try {
      await Share.share({
        message: `${desc}\n${url}`,
        title: 'Share PayGuard payment link',
      });
    } catch {
      notice.error('Share unavailable', 'Could not open the share sheet');
    }
  }, [notice]);

  const handleCancel = (id: string, desc: string) => {
    notice.confirm({
      title: 'Cancel Payment Link',
      message: `Cancel "${desc}"? This can\u2019t be undone.`,
      confirmLabel: 'Yes, Cancel',
      cancelLabel: 'No',
      onConfirm: async () => {
        try {
          await paymentLinkApi.delete(id);
          setLinks(prev => prev.filter(l => l.id !== id));
          notice.success('Payment link cancelled');
        } catch {
          notice.error();
        }
      },
    });
  };

  // conversionRate arrives from the backend ALREADY as a percentage (0-100),
  // so it must be rendered as-is — multiplying by 100 again shows 5000% for a
  // single 50% conversion (see DashboardScreen analytics too).
  const conversionRate = analytics && analytics.conversionRate != null
    ? analytics.conversionRate.toFixed(1) + '%'
    : '-';

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.loadingText}>Loading payment links...</Text>
        </View>
      </View>
    );
  }

  const extractToken = (input: string): string => {
    const trimmed = (input || '').trim();
    if (!trimmed) return '';
    if (trimmed.includes('/pay/')) return trimmed.split('/pay/').pop()?.split('?')[0] || trimmed;
    return trimmed;
  };

  const handleVerify = async () => {
    // A user who hasn't completed KYC (BVN + payout bank) must not verify a
    // payment link. The backend also rejects this with 403; guard here for UX.
    if (!escrowKycOk) {
      notice.info('KYC Required', 'Complete your KYC verification before accepting payment links');
      setShowVerifyInput(false);
      setVerifyInput('');
      return;
    }
    const token = extractToken(verifyInput);
    if (!token) { toast.warning('Please paste the payment link'); return; }
    setVerifying(true);
    try {
      const link = await paymentLinkApi.getByToken(token);
      if (link.status !== 'Active') {
        notice.error('Link unavailable', `This link is ${link.status.toLowerCase()}. It can no longer be accepted.`);
        return;
      }
      setVerifiedLink(link);
      setShowDetailsModal(true);
    } catch (e: any) {
      if (e?.response?.status === 403) {
        notice.info('KYC Required', 'Complete your KYC verification before accepting payment links');
      } else {
        notice.error('Link not found', 'We couldn\u2019t find that link. Check the token and try again.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleDecline = async () => {
    if (!verifiedLink) return;
    setAccepting(true);
    try {
      const token = extractToken(verifiedLink.shareUrl) || verifiedLink.id;
      await paymentLinkApi.decline(token);
      toast.success('Payment link cancelled');
      setShowDetailsModal(false);
      setVerifiedLink(null);
      setVerifyInput('');
    } catch {
      notice.error();
    } finally {
      setAccepting(false);
    }
  };

  const handleAgreeAndContinue = async () => {
    if (!verifiedLink) return;
    setAccepting(true);
    try {
      const token = extractToken(verifiedLink.shareUrl) || verifiedLink.id;
      const result = await paymentLinkApi.redeem(token);
      setShowDetailsModal(false);
      setVerifiedLink(null);
      setVerifyInput('');
      setShowVerifyInput(false);
      navigation.navigate('Payment', {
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
      });
    } catch {
      notice.error();
    } finally {
      setAccepting(false);
    }
  };

  // Buyer view — show verify payment link UI
  if (!isSeller) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
            <Icons.ArrowLeft size={20} color={Colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Payment Links</Text>
            <Text style={styles.subtitle}>Redeem a seller's payment link</Text>
          </View>
        </View>

        {!showVerifyInput ? (
          <View style={styles.buyerCard}>
            <Icons.PaymentLinks size={48} color={Colors.accent} />
            <Text style={styles.buyerCardTitle}>Have a Payment Link?</Text>
            <Text style={styles.buyerCardDesc}>
              Paste the seller's payment link or token below to view the item details and accept the transaction.
            </Text>
            {!escrowKycOk ? (
              <>
                <View style={styles.kycWarning}>
                  <Icons.AlertTriangle size={16} color={Colors.warning} />
                  <Text style={styles.kycWarningText}>
                    Complete your KYC verification (BVN + payout bank) before you can accept payment links.
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.primaryBtn, styles.verifyBtn, styles.verifyBtnDisabled]}
                  onPress={() => navigation.navigate('Kyc')}
                  activeOpacity={0.8}>
                  <Icons.Lock size={16} color="#000" />
                  <Text style={styles.primaryBtnText}>Complete KYC Verification</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={[styles.primaryBtn, styles.verifyBtn]} onPress={() => setShowVerifyInput(true)}>
                <Icons.Eye size={16} color="#000" />
                <Text style={styles.primaryBtnText}>Verify Payment Link</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.verifyCard}>
            <View style={styles.verifyCardHeader}>
              <Icons.PaymentLinks size={20} color={Colors.accent} />
              <Text style={styles.verifyCardTitle}>Verify Payment Link</Text>
            </View>
            <Text style={styles.verifyCardDesc}>
              Paste the full URL or token to view item details.
            </Text>
            <TextInput style={[styles.input, styles.monoInput]}
              placeholder="Paste full URL or token..."
              autoCapitalize="none" autoCorrect={false}
              value={verifyInput} onChangeText={setVerifyInput}
              placeholderTextColor={Colors.dark.textMuted}
              onSubmitEditing={handleVerify} />
            <View style={styles.verifyActions}>
              <TouchableOpacity style={styles.outlineBtn} onPress={() => setShowVerifyInput(false)}>
                <Text style={styles.outlineBtnText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleVerify} disabled={verifying}>
                {verifying
                  ? <ActivityIndicator color="#000" size="small" />
                  : <>
                      <Icons.Eye size={16} color="#000" />
                      <Text style={styles.primaryBtnText}>Verify & View</Text>
                    </>}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Item details + agree modal ─────────────────────────── */}
        <Modal visible={showDetailsModal} transparent animationType="fade"
          onRequestClose={() => { if (!accepting) { setShowDetailsModal(false); setVerifiedLink(null); } }}>
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1}
            onPress={() => { if (!accepting) { setShowDetailsModal(false); setVerifiedLink(null); } }}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Review Item & Agree</Text>

              {verifiedLink && (
                <>
                  {/* Seller profile */}
                  <View style={styles.detailSellerRow}>
                    <View style={styles.detailSellerAvatar}>
                      <Text style={styles.detailSellerAvatarText}>
                        {(verifiedLink.sellerName || 'S').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{flex: 1}}>
                      <Text style={styles.detailSellerName} numberOfLines={1}>
                        {verifiedLink.sellerName || 'Verified Seller'}
                      </Text>
                      <Text style={styles.detailSellerTrust}>
                        {verifiedLink.sellerTrustScore != null
                          ? `Trust score: ${verifiedLink.sellerTrustScore.toFixed(0)}`
                          : 'Verified seller'}
                      </Text>
                    </View>
                  </View>

                  {/* Item description */}
                  <View style={styles.detailItemBlock}>
                    <Text style={styles.detailCategory}>{verifiedLink.category}</Text>
                    <Text style={styles.detailItemName}>{verifiedLink.description}</Text>
                    {verifiedLink.detailedDescription ? (
                      <Text style={styles.detailItemDesc}>{verifiedLink.detailedDescription}</Text>
                    ) : null}
                    <Text style={styles.detailQty}>
                      Qty {verifiedLink.quantity} × {formatAmount(verifiedLink.unitPrice)}
                    </Text>
                  </View>

                  {/* Amounts */}
                  <View style={styles.detailFeeRow}>
                    <Text style={styles.detailFeeLabel}>Item amount</Text>
                    <Text style={styles.detailFeeValue}>
                      {formatAmount(verifiedLink.escrowAmount || verifiedLink.totalPrice)}
                    </Text>
                  </View>
                  {(verifiedLink.deliveryFee || 0) > 0 && (
                    <View style={styles.detailFeeRow}>
                      <Text style={styles.detailFeeLabel}>Delivery fee</Text>
                      <Text style={styles.detailFeeValue}>{formatAmount(verifiedLink.deliveryFee)}</Text>
                    </View>
                  )}
                  <View style={styles.detailFeeRow}>
                    <Text style={styles.detailFeeLabel}>Platform fee (1%)</Text>
                    <Text style={styles.detailFeeValue}>{formatAmount(verifiedLink.buyerFee)}</Text>
                  </View>
                  <View style={styles.detailTotalRow}>
                    <Text style={styles.detailTotalLabel}>Total</Text>
                    <Text style={styles.detailTotalValue}>{formatAmount(verifiedLink.totalPrice)}</Text>
                  </View>
                </>
              )}

              <View style={styles.verifyActions}>
                <TouchableOpacity style={styles.outlineBtn} onPress={handleDecline} disabled={accepting}>
                  <Text style={styles.outlineBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleAgreeAndContinue} disabled={accepting}>
                  {accepting
                    ? <ActivityIndicator color="#000" size="small" />
                    : <>
                        <Icons.Check size={16} color="#000" />
                        <Text style={styles.primaryBtnText}>Agree & Continue</Text>
                      </>}
                </TouchableOpacity>
              </View>
              <Text style={styles.modalHint}>
                Cancelling marks the link as cancelled for the seller. Agreeing creates the escrow and takes you to secure payment.
              </Text>
            </View>
          </TouchableOpacity>
        </Modal>
      </ScrollView>
    );
  }

  // Seller view
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>

      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Escrow Links</Text>
          <Text style={styles.subtitle}>Create shareable payment links for buyers</Text>
        </View>
        {/* Single Generate Link action lives here at the top right */}
        {isKycOk ? (
          <TouchableOpacity style={styles.headerGenerateBtn} onPress={() => navigation.navigate('CreatePaymentLink')} activeOpacity={0.8}>
            <Icons.PlusCircle size={14} color="#000" />
            <Text style={styles.headerGenerateBtnText}>Generate Link</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Analytics Stats Grid */}
      {analytics && (
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.PaymentLinks size={14} color={Colors.dark.textMuted} />
              <Text style={styles.statLabel}>Total</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.info}]}>{analytics.totalLinks || 0}</Text>
            <Text style={styles.statSub}>All payment links</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.CheckCircle size={14} color={Colors.dark.textMuted} />
              <Text style={styles.statLabel}>Active</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.success}]}>{analytics.activeLinks || 0}</Text>
            <Text style={styles.statSub}>Currently live</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.TrendingUp size={14} color={Colors.dark.textMuted} />
              <Text style={styles.statLabel}>Conversion</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.dark.text}]}>{conversionRate}</Text>
            <Text style={styles.statSub}>Redeemed / total</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.DollarSign size={14} color={Colors.dark.textMuted} />
              <Text style={styles.statLabel}>Volume</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.escrow}]}>{formatAmount(analytics.totalVolume)}</Text>
            <Text style={styles.statSub}>Total escrow value</Text>
          </View>
        </View>
      )}

      {/* KYC Warning */}
      {!isKycOk && (
        <View style={styles.kycWarning}>
          <Icons.AlertTriangle size={16} color={Colors.warning} />
          <Text style={styles.kycWarningText}>
            Your KYC status must be <Text style={{fontWeight: '700'}}>Verified</Text> to generate payment links.{' '}
            {user?.kycStatus === 'Rejected'
              ? 'Your KYC was rejected. Please resubmit from the KYC page.'
              : user?.kycStatus === 'Pending'
                ? 'Your KYC is pending review.'
                : 'Complete KYC verification to receive your Escrow ID.'}
          </Text>
        </View>
      )}

      {/* Empty State */}
      {links.length === 0 ? (
        <View style={styles.emptyState}>
          <Icons.PaymentLinks size={48} color={Colors.dark.textMuted} />
          <Text style={styles.emptyTitle}>No escrow links yet</Text>
          <Text style={styles.emptyDesc}>Create your first link to share with buyers.</Text>
        </View>
      ) : (
        /* Links List — compact text rows */
        <View style={styles.linksSection}>
          <Text style={styles.sectionTitle}>All Links ({links.length})</Text>
          {links.map(link => {
            const parsed = parseDescription(link.description);
            return (
              <View key={link.id} style={styles.linkRowCompact}>
                <View style={styles.linkTitleRow}>
                  {parsed.category && <Text style={styles.linkCategory}>{parsed.category}</Text>}
                  <Text style={styles.linkDesc} numberOfLines={1}>{parsed.text}</Text>
                </View>
                <View style={styles.linkMetaRow}>
                  <Text style={styles.linkAmount}>{formatAmount(link.sellerPayout != null ? link.sellerPayout : link.totalPrice)}</Text>
                  <View style={[styles.statusBadge, {backgroundColor: statusColor(link.status) + '20'}]}>
                    <Text style={[styles.statusText, {color: statusColor(link.status)}]}>
                      {statusLabel(link.status)}
                    </Text>
                  </View>
                  <Text style={styles.linkFooterText}>{link.viewCount || 0} views</Text>
                  <Text style={styles.linkFooterDot}>·</Text>
                  <Text style={styles.linkFooterText}>{formatDate(link.createdAt)}</Text>
                </View>
                <View style={styles.linkActions}>
                  <TouchableOpacity
                    style={[styles.actionBtn, link.status === 'Cancelled' && styles.actionBtnDisabled]}
                    onPress={() => {
                      if (link.status === 'Cancelled') return;
                      const url = link.shareUrl || link.id;
                      notice.info('Payment Link', url, 'Done');
                    }}
                    disabled={link.status === 'Cancelled'}
                    accessibilityState={{disabled: link.status === 'Cancelled'}}>
                    <Icons.Eye size={12} color={link.status === 'Cancelled' ? Colors.dark.textMuted : Colors.accent} />
                    <Text style={[styles.actionBtnText, link.status === 'Cancelled' && styles.actionBtnTextDisabled]}>View</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => handleShare(link.shareUrl || link.id, parsed.text)}>
                    <Icons.Share size={12} color={Colors.accent} />
                    <Text style={styles.actionBtnText}>Share</Text>
                  </TouchableOpacity>
                  {link.status !== 'Cancelled' && link.status !== 'Paid' && (
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleCancel(link.id, parsed.text)}>
                      <Icons.XCircle size={12} color={Colors.danger} />
                      <Text style={[styles.actionBtnText, {color: Colors.danger}]}>Cancel</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  center: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.dark.bg},
  loadingText: {color: Colors.dark.textMuted, fontSize: FontSize.md, marginTop: Spacing.md},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text},
  subtitle: {fontSize: FontSize.sm, color: Colors.dark.textMuted, marginTop: 2, lineHeight: 18},
  headerGenerateBtn: {flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.accent,
    borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 8, marginTop: 2,
    justifyContent: 'center',},
  headerGenerateBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.xs,
    textAlign: 'center',},

  // Stats
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.md, width: '48%'},
  statHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4},
  statLabel: {fontSize: 10, fontWeight: '600', color: Colors.dark.textMuted, textTransform: 'uppercase', letterSpacing: 0.3},
  statValue: {fontSize: FontSize['3xl'], fontWeight: '700', marginTop: 2},
  statSub: {fontSize: 10, color: Colors.dark.textMuted, marginTop: 1},

  // KYC warning
  kycWarning: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: Colors.warningLight,
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  kycWarningText: {flex: 1, fontSize: FontSize.xs, color: Colors.warning, lineHeight: 18},

  // Empty state
  emptyState: {alignItems: 'center', paddingVertical: '20%', gap: Spacing.sm},
  emptyTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.dark.text, marginTop: Spacing.md},
  emptyDesc: {fontSize: FontSize.sm, color: Colors.dark.textMuted, textAlign: 'center'},

  // Links section
  linksSection: {marginTop: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.dark.text, marginBottom: Spacing.md},

  linkRowCompact: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm},
  linkTitleRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  linkCategory: {fontSize: 10, color: Colors.dark.textMuted, fontWeight: '600'},
  linkDesc: {flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.text},
  linkMetaRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 3, flexWrap: 'wrap'},
  linkAmount: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  statusBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2},
  statusText: {fontSize: 10, fontWeight: '700'},
  linkFooterText: {fontSize: 10, color: Colors.dark.textMuted},
  linkFooterDot: {fontSize: 10, color: Colors.dark.textMuted},

  // Link actions
  linkActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm, paddingTop: Spacing.sm,
    borderTopWidth: 1, borderTopColor: Colors.dark.border},
  actionBtn: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, minHeight: 48,
    justifyContent: 'center',},
  actionBtnDisabled: {opacity: 0.45},
  actionBtnTextDisabled: {color: Colors.dark.textMuted},
  actionBtnText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '500',
    textAlign: 'center',},

  // Buyer view
  buyerCard: {alignItems: 'center', gap: Spacing.md, padding: Spacing['2xl'], marginTop: '10%'},
  buyerCardTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.dark.text, textAlign: 'center'},
  buyerCardDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: Spacing.md},

  verifyCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, gap: Spacing.md},
  verifyCardHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  verifyCardTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  verifyCardDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, lineHeight: 20},
  input: {backgroundColor: Colors.dark.bg, borderWidth: 1.5, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md},
  monoInput: {fontFamily: 'monospace'},
  verifyActions: {flexDirection: 'row', gap: Spacing.md, justifyContent: 'flex-end', marginTop: Spacing.md},

  // Shared
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start'},
  verifyBtn: {alignSelf: 'stretch', justifyContent: 'center'},
  verifyBtnDisabled: {backgroundColor: Colors.dark.textMuted, opacity: 0.9},
  primaryBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  outlineBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    borderWidth: 1, borderColor: Colors.dark.border,
    justifyContent: 'center',
    alignItems: 'center',},
  outlineBtnText: {color: Colors.dark.textMuted, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},

  // Item-details modal
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: Colors.dark.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: Colors.dark.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text, marginBottom: Spacing.lg},
  detailSellerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md,
    paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  detailSellerAvatar: {width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  detailSellerAvatarText: {color: '#000', fontWeight: '800', fontSize: 18},
  detailSellerName: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  detailSellerTrust: {fontSize: FontSize.xs, color: Colors.success, marginTop: 2},
  detailItemBlock: {marginBottom: Spacing.md},
  detailCategory: {fontSize: 10, color: Colors.dark.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3},
  detailItemName: {fontSize: FontSize.lg, fontWeight: '700', color: Colors.dark.text, marginTop: 2},
  detailItemDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginTop: 4, lineHeight: 18},
  detailQty: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 4},
  detailFeeRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5},
  detailFeeLabel: {fontSize: FontSize.sm, color: Colors.dark.textSecondary},
  detailFeeValue: {fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500'},
  detailTotalRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.xs, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.dark.border},
  detailTotalLabel: {fontSize: FontSize.md, fontWeight: '700', color: Colors.dark.text},
  detailTotalValue: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  modalHint: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: Spacing.md, lineHeight: 16},
});
