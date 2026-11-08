import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, TextInput, Modal, Share, FlatList,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useNotice} from '../../context/NoticeContext';
import {isKycVerified} from '../../utils/kyc';
import {paymentLinkApi} from '../../api/paymentLink';
import {PaymentLinkResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import type {ThemeTokens} from '../../theme';

function parseDescription(desc?: string): {category?: string; text: string} {
  if (!desc) return {text: '-'};
  const parts = desc.split(' - ');
  if (parts.length >= 2 && parts[0].includes(':')) {
    return {category: parts[0].replace(':', '').trim(), text: parts.slice(1).join(' - ')};
  }
  return {text: desc};
}

function statusLabel(s?: string): string {
  return s || 'Unknown';
}

function formatAmount(v?: number): string {
  return v ? `₦${v.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : '₦0.00';
}

// §27.11/T-1: a directed link that accumulated wrong-recipient access attempts
// is a forwarding/phishing red flag the seller must see. Rendered inline on the
// link card so it surfaces without opening the link.
function MismatchWarning({count}: {count?: number}) {
  // Sits at module scope, so the screen's `styles` binding is not in scope here; the
  // hoisted MarginTop entry lives in the themed factory, so resolve it via the hook.
  const styles = useThemedStyles(makeStyles);
  if (!count || count <= 0) return null;
  return (
    <View style={styles.MarginTop}>
      <Text style={[styles.mismatchTitle, {color: Colors.danger}]}>
        ⚠ {count} wrong-recipient attempt{count === 1 ? '' : 's'} on this directed link
      </Text>
      <Text style={[styles.mismatchBody, {color: Colors.danger}]}>
        Someone other than the intended buyer tried to open or redeem it. If you did
        not share it elsewhere, the link may have been forwarded — consider cancelling it.
      </Text>
    </View>
  );
}

function formatDate(d?: string): string {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'});
}

export default function PaymentLinksScreen({navigation}: any) {
  const {user, activeRole} = useAuth();
  const toast = useToast();
  const notice = useNotice();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  function statusColor(s?: string): string {
    if (s === 'Active' || s === 'Paid') return Colors.success;
    if (s === 'Pending') return Colors.warning;
    if (s === 'Expired' || s === 'Cancelled') return Colors.danger;
    return colors.textMuted;
  }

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
          <Icons.PaymentLinks size={28} color={colors.text} style={styles.headerIcon} />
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
                  activeOpacity={0.8}
                  accessibilityRole="button" accessibilityLabel="Complete KYC verification">
                  <Icons.Lock size={16} color={colors.onAccent} />
                  <Text style={styles.primaryBtnText}>Complete KYC Verification</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={[styles.primaryBtn, styles.verifyBtn]} onPress={() => setShowVerifyInput(true)}
                accessibilityRole="button" accessibilityLabel="Verify payment link">
                <Icons.Eye size={16} color={colors.onAccent} />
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
              placeholderTextColor={colors.textMuted}
              onSubmitEditing={handleVerify} />
            <View style={styles.verifyActions}>
              <TouchableOpacity style={styles.outlineBtn} onPress={() => setShowVerifyInput(false)}
                accessibilityRole="button" accessibilityLabel="Back">
                <Text style={styles.outlineBtnText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleVerify} disabled={verifying}
                accessibilityRole="button" accessibilityLabel="Verify and view payment link"
                accessibilityState={{disabled: verifying, busy: verifying}}>
                {verifying
                  ? <ActivityIndicator color={colors.onAccent} size="small" />
                  : <>
                      <Icons.Eye size={16} color={colors.onAccent} />
                      <Text style={styles.primaryBtnText}>Verify & View</Text>
                    </>}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Item details + agree modal ─────────────────────────── */}
        <Modal visible={showDetailsModal} transparent animationType="fade"
          onRequestClose={() => { if (!accepting) { setShowDetailsModal(false); setVerifiedLink(null); } }}
          accessibilityViewIsModal>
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
                    <View style={styles.Flex}>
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
                <TouchableOpacity style={styles.outlineBtn} onPress={handleDecline} disabled={accepting}
                  accessibilityRole="button" accessibilityLabel="Cancel payment link"
                  accessibilityState={{disabled: accepting, busy: accepting}}>
                  <Text style={styles.outlineBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleAgreeAndContinue} disabled={accepting}
                  accessibilityRole="button" accessibilityLabel="Agree and continue to payment"
                  accessibilityState={{disabled: accepting, busy: accepting}}>
                  {accepting
                    ? <ActivityIndicator color={colors.onAccent} size="small" />
                    : <>
                        <Icons.Check size={16} color={colors.onAccent} />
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
    <View style={styles.container}>
      <FlatList
        data={links}
        keyExtractor={(l: PaymentLinkResult) => l.id}
        initialNumToRender={12}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
        }
        ListHeaderComponent={
          <>
      {/* Header */}
      <View style={styles.headerRow}>
        <Icons.PaymentLinks size={28} color={colors.text} style={styles.headerIcon} />
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Escrow Links</Text>
          <Text style={styles.subtitle}>Create shareable payment links for buyers</Text>
        </View>
        {/* Single Generate Link action lives here at the top right */}
        {isKycOk ? (
          <TouchableOpacity style={styles.headerGenerateBtn} onPress={() => navigation.navigate('CreatePaymentLink')} activeOpacity={0.8}
          accessibilityRole="button" accessibilityLabel="Generate new payment link">
          <Icons.PlusCircle size={14} color={colors.onAccent} />
          <Text style={styles.headerGenerateBtnText}>Generate Link</Text>
        </TouchableOpacity>
        ) : null}
      </View>

      {/* Analytics Stats Grid */}
      {analytics && (
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.PaymentLinks size={14} color={colors.textMuted} />
              <Text style={styles.statLabel}>Total</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.info}]}>{analytics.totalLinks || 0}</Text>
            <Text style={styles.statSub}>All payment links</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.CheckCircle size={14} color={colors.textMuted} />
              <Text style={styles.statLabel}>Active</Text>
            </View>
            <Text style={[styles.statValue, {color: Colors.success}]}>{analytics.activeLinks || 0}</Text>
            <Text style={styles.statSub}>Currently live</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.TrendingUp size={14} color={colors.textMuted} />
              <Text style={styles.statLabel}>Conversion</Text>
            </View>
            <Text style={[styles.statValue, {color: colors.text}]}>{conversionRate}</Text>
            <Text style={styles.statSub}>Redeemed / total</Text>
          </View>
          <View style={styles.statCard}>
            <View style={styles.statHeader}>
              <Icons.DollarSign size={14} color={colors.textMuted} />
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
            Your KYC status must be <Text style={styles.FontWeight}>Verified</Text> to generate payment links.{' '}
            {user?.kycStatus === 'Rejected'
              ? 'Your KYC was rejected. Please resubmit from the KYC page.'
              : user?.kycStatus === 'Pending'
                ? 'Your KYC is pending review.'
                : 'Complete KYC verification to receive your Escrow ID.'}
          </Text>
        </View>
      )}

      {/* Section title only when there's a list to show */}
      {links.length > 0 && (
        <View style={styles.linksSection}>
          <Text style={styles.sectionTitle}>All Links ({links.length})</Text>
        </View>
      )}
          </>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Icons.PaymentLinks size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>No escrow links yet</Text>
            <Text style={styles.emptyDesc}>Create your first link to share with buyers.</Text>
          </View>
        }
        renderItem={({item}) => {
          const parsed = parseDescription(item.description);
          return (
            <View style={styles.linkRowCompact}>
              <View style={styles.linkTitleRow}>
                {parsed.category && <Text style={styles.linkCategory}>{parsed.category}</Text>}
                <Text style={styles.linkDesc} numberOfLines={1}>{parsed.text}</Text>
              </View>
              <View style={styles.linkMetaRow}>
                <Text style={styles.linkAmount}>{formatAmount(item.sellerPayout != null ? item.sellerPayout : item.totalPrice)}</Text>
                <View style={[styles.statusBadge, {backgroundColor: statusColor(item.status) + '20'}]}>
                  <Text style={[styles.statusText, {color: statusColor(item.status)}]}>
                    {statusLabel(item.status)}
                  </Text>
                </View>
                <Text style={styles.linkFooterText}>{item.viewCount || 0} views</Text>
                <Text style={styles.linkFooterDot}>·</Text>
                <Text style={styles.linkFooterText}>{formatDate(item.createdAt)}</Text>
              </View>
              <View style={styles.linkActions}>
                <TouchableOpacity
                  style={[styles.actionBtn, item.status === 'Cancelled' && styles.actionBtnDisabled]}
                  onPress={() => {
                    if (item.status === 'Cancelled') return;
                    const url = item.shareUrl || item.id;
                    notice.info('Payment Link', url, 'Done');
                  }}
                  disabled={item.status === 'Cancelled'}
                  accessibilityRole="button"
                  accessibilityLabel={`View payment link for ${parsed.text}`}
                  accessibilityState={{disabled: item.status === 'Cancelled'}}>
                  <Icons.Eye size={12} color={item.status === 'Cancelled' ? colors.textMuted : Colors.accent} />
                  <Text style={[styles.actionBtnText, item.status === 'Cancelled' && styles.actionBtnTextDisabled]}>View</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => handleShare(item.shareUrl || item.id, parsed.text)}
                  accessibilityRole="button" accessibilityLabel={`Share payment link for ${parsed.text}`}>
                  <Icons.Share size={12} color={Colors.accent} />
                  <Text style={styles.actionBtnText}>Share</Text>
                </TouchableOpacity>
                {item.status !== 'Cancelled' && item.status !== 'Paid' && (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => handleCancel(item.id, parsed.text)}
                    accessibilityRole="button" accessibilityLabel={`Cancel payment link for ${parsed.text}`}>
                    <Icons.XCircle size={12} color={Colors.danger} />
                    <Text style={[styles.actionBtnText, {color: Colors.danger}]}>Cancel</Text>
                  </TouchableOpacity>
                )}
              </View>
              {/* §27.11/T-1: seller-visible mismatch red flag */}
              <MismatchWarning count={item.mismatchAttemptCount} />
            </View>
          );
        }}
      />
    </View>
  );
}
const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  mismatchTitle: {fontSize: 12, fontWeight: '600'},
  mismatchBody: {fontSize: 11, opacity: 0.85, marginTop: 2},
  MarginTop: { marginTop: 8,
      padding: 8,
      borderRadius: 8,
      backgroundColor: 'rgba(248,113,113,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(248,113,113,0.30)', },
  Flex: { flex: 1 },
  FontWeight: { fontWeight: '700' },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  center: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg},
  loadingText: {color: colors.textMuted, fontSize: FontSize.md, marginTop: Spacing.md},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  headerIcon: {marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 18},
  headerGenerateBtn: {flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.accent,
    borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 8, marginTop: 2,
    justifyContent: 'center',},
  headerGenerateBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xs,
    textAlign: 'center',},

  // Stats
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.md, width: '48%'},
  statHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4},
  statLabel: {fontSize: FontSize.xs2, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.3},
  statValue: {fontSize: FontSize['3xl'], fontWeight: '700', marginTop: 2},
  statSub: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 1},

  // KYC warning
  kycWarning: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: Colors.warningLight,
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  kycWarningText: {flex: 1, fontSize: FontSize.xs, color: Colors.warning, lineHeight: 18},

  // Empty state
  emptyState: {alignItems: 'center', paddingVertical: '20%', gap: Spacing.sm},
  emptyTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, marginTop: Spacing.md},
  emptyDesc: {fontSize: FontSize.sm, color: colors.textMuted, textAlign: 'center'},

  // Links section
  linksSection: {marginTop: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: colors.text, marginBottom: Spacing.md},

  linkRowCompact: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm},
  linkTitleRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  linkCategory: {fontSize: FontSize.xs2, color: colors.textMuted, fontWeight: '600'},
  linkDesc: {flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: colors.text},
  linkMetaRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 3, flexWrap: 'wrap'},
  linkAmount: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  statusBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2},
  statusText: {fontSize: FontSize.xs2, fontWeight: '700'},
  linkFooterText: {fontSize: FontSize.xs2, color: colors.textMuted},
  linkFooterDot: {fontSize: FontSize.xs2, color: colors.textMuted},

  // Link actions
  linkActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm, paddingTop: Spacing.sm,
    borderTopWidth: 1, borderTopColor: colors.border},
  actionBtn: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, minHeight: 48,
    justifyContent: 'center',},
  actionBtnDisabled: {opacity: 0.45},
  actionBtnTextDisabled: {color: colors.textMuted},
  actionBtnText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '500',
    textAlign: 'center',},

  // Buyer view
  buyerCard: {alignItems: 'center', gap: Spacing.md, padding: Spacing['2xl'], marginTop: '10%'},
  buyerCardTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, textAlign: 'center'},
  buyerCardDesc: {fontSize: FontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: Spacing.md},

  verifyCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, gap: Spacing.md},
  verifyCardHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  verifyCardTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  verifyCardDesc: {fontSize: FontSize.sm, color: colors.textSecondary, lineHeight: 20},
  input: {backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md},
  monoInput: {fontFamily: 'monospace'},
  verifyActions: {flexDirection: 'row', gap: Spacing.md, justifyContent: 'flex-end', marginTop: Spacing.md},

  // Shared
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
  },
  verifyBtn: {alignSelf: 'stretch', justifyContent: 'center'},
  verifyBtnDisabled: {backgroundColor: colors.textMuted, opacity: 0.9},
  primaryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md},
  outlineBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    borderWidth: 1, borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',},
  outlineBtnText: {color: colors.textMuted, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},

  // Item-details modal
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: colors.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: colors.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, marginBottom: Spacing.lg},
  detailSellerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md,
    paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border},
  detailSellerAvatar: {width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  detailSellerAvatarText: {color: colors.onAccent, fontWeight: '800', fontSize: FontSize['2xl']},
  detailSellerName: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  detailSellerTrust: {fontSize: FontSize.xs, color: Colors.success, marginTop: 2},
  detailItemBlock: {marginBottom: Spacing.md},
  detailCategory: {fontSize: FontSize.xs2, color: colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3},
  detailItemName: {fontSize: FontSize.lg, fontWeight: '700', color: colors.text, marginTop: 2},
  detailItemDesc: {fontSize: FontSize.sm, color: colors.textSecondary, marginTop: 4, lineHeight: 18},
  detailQty: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 4},
  detailFeeRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5},
  detailFeeLabel: {fontSize: FontSize.sm, color: colors.textSecondary},
  detailFeeValue: {fontSize: FontSize.sm, color: colors.text, fontWeight: '500'},
  detailTotalRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.xs, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border},
  detailTotalLabel: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  detailTotalValue: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.accent},
  modalHint: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: Spacing.md, lineHeight: 16},
});
