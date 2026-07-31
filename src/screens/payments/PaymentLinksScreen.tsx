import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl, ActivityIndicator, TextInput,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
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

  const [links, setLinks] = useState<PaymentLinkResult[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  // For buyer: show verification UI instead
  const [showVerifyInput, setShowVerifyInput] = useState(false);
  const [verifyInput, setVerifyInput] = useState('');

  const isKycOk = !!user?.kycEscrowId;
  const isSeller = activeRole === 'Seller';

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

  const handleCancel = (id: string, desc: string) => {
    Alert.alert('Cancel', `Cancel "${desc}"?`, [
      {text: 'No', style: 'cancel'},
      {text: 'Yes, Cancel', style: 'destructive', onPress: async () => {
        try {
          await paymentLinkApi.delete(id);
          setLinks(prev => prev.filter(l => l.id !== id));
          toast.success('Payment link cancelled');
        } catch { toast.error('Failed to cancel link'); }
      }},
    ]);
  };

  const conversionRate = analytics ? ((analytics.conversionRate || 0) * 100).toFixed(1) + '%' : '-';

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

  // Buyer view — show verify payment link UI
  if (!isSeller) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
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
            <TouchableOpacity style={[styles.primaryBtn, styles.verifyBtn]} onPress={() => setShowVerifyInput(true)}>
              <Icons.Eye size={16} color="#000" />
              <Text style={styles.primaryBtnText}>Verify Payment Link</Text>
            </TouchableOpacity>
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
              onSubmitEditing={async () => {
                const input = verifyInput.trim();
                if (!input) { toast.warning('Please paste the payment link'); return; }
                let token = input;
                if (input.includes('/pay/')) token = input.split('/pay/').pop()?.split('?')[0] || input;
                try {
                  const link = await paymentLinkApi.getByToken(token);
                  Alert.alert('Link Found', `Item: ${link.description}\nAmount: ${formatAmount(link.totalPrice)}\nStatus: ${link.status}`);
                } catch {
                  toast.error('Link not found. Check the token and try again.');
                }
              }} />
            <View style={styles.verifyActions}>
              <TouchableOpacity style={styles.outlineBtn} onPress={() => setShowVerifyInput(false)}>
                <Text style={styles.outlineBtnText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={async () => {
                const input = verifyInput.trim();
                if (!input) { toast.warning('Please paste the payment link'); return; }
                let token = input;
                if (input.includes('/pay/')) token = input.split('/pay/').pop()?.split('?')[0] || input;
                try {
                  const link = await paymentLinkApi.getByToken(token);
                  Alert.alert('Link Found', `Item: ${link.description}\nAmount: ${formatAmount(link.totalPrice)}\nStatus: ${link.status}`);
                } catch {
                  toast.error('Link not found. Check the token and try again.');
                }
              }}>
                <Icons.Eye size={16} color="#000" />
                <Text style={styles.primaryBtnText}>Verify & View</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    );
  }

  // Seller view
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>

      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Escrow Links</Text>
          <Text style={styles.subtitle}>Create shareable payment links for buyers</Text>
        </View>
        <TouchableOpacity onPress={onRefresh} style={styles.refreshBtn}>
          <Icons.Refresh size={18} color={Colors.accent} />
        </TouchableOpacity>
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

      {/* Generate Button / KYC Warning */}
      {isKycOk ? (
        <TouchableOpacity style={styles.generateBtn} onPress={() => navigation.navigate('CreatePaymentLink')}>
          <Icons.PlusCircle size={18} color="#000" />
          <Text style={styles.generateBtnText}>Generate Link</Text>
        </TouchableOpacity>
      ) : (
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
          {isKycOk && (
            <TouchableOpacity style={[styles.primaryBtn, {marginTop: Spacing.lg}]}
              onPress={() => navigation.navigate('CreatePaymentLink')}>
              <Icons.PlusCircle size={16} color="#000" />
              <Text style={styles.primaryBtnText}>Generate Link</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        /* Links List */
        <View style={styles.linksSection}>
          <Text style={styles.sectionTitle}>All Links ({links.length})</Text>
          {links.map(link => {
            const parsed = parseDescription(link.description);
            return (
              <View key={link.id} style={styles.linkCard}>
                <View style={styles.linkRow}>
                  <View style={styles.linkInfo}>
                    {parsed.category && <Text style={styles.linkCategory}>{parsed.category}</Text>}
                    <Text style={styles.linkDesc} numberOfLines={1}>{parsed.text}</Text>
                    <View style={styles.linkMetaRow}>
                      <Text style={styles.linkAmount}>{formatAmount(link.totalPrice)}</Text>
                      <View style={[styles.statusBadge, {backgroundColor: statusColor(link.status) + '20'}]}>
                        <Text style={[styles.statusText, {color: statusColor(link.status)}]}>
                          {statusLabel(link.status)}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.linkFooter}>
                      <Text style={styles.linkFooterText}>{link.viewCount || 0} views</Text>
                      <Text style={styles.linkFooterDot}>·</Text>
                      <Text style={styles.linkFooterText}>{formatDate(link.createdAt)}</Text>
                    </View>
                  </View>
                  <Icons.ChevronRight size={16} color={Colors.dark.textMuted} />
                </View>
                <View style={styles.linkActions}>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => {
                    const url = link.shareUrl || link.id;
                    Alert.alert('Link', url);
                  }}>
                    <Icons.Eye size={14} color={Colors.accent} />
                    <Text style={styles.actionBtnText}>View Link</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => {
                    const url = link.shareUrl || link.id;
                    Alert.alert('Copied', url);
                  }}>
                    <Icons.Copy size={14} color={Colors.accent} />
                    <Text style={styles.actionBtnText}>Copy</Text>
                  </TouchableOpacity>
                  {link.status !== 'Cancelled' && link.status !== 'Paid' && (
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleCancel(link.id, parsed.text)}>
                      <Icons.XCircle size={14} color={Colors.danger} />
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
  refreshBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},

  // Stats
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.md, width: '48%'},
  statHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4},
  statLabel: {fontSize: 10, fontWeight: '600', color: Colors.dark.textMuted, textTransform: 'uppercase', letterSpacing: 0.3},
  statValue: {fontSize: FontSize['3xl'], fontWeight: '700', marginTop: 2},
  statSub: {fontSize: 10, color: Colors.dark.textMuted, marginTop: 1},

  // Generate
  generateBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: Spacing.lg},
  generateBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},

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

  linkCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  linkRow: {flexDirection: 'row', alignItems: 'center'},
  linkInfo: {flex: 1},
  linkCategory: {fontSize: 10, color: Colors.dark.textMuted, fontWeight: '600'},
  linkDesc: {fontSize: FontSize.md, fontWeight: '600', color: Colors.dark.text, marginTop: 2},
  linkMetaRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 4},
  linkAmount: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  statusBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2},
  statusText: {fontSize: 10, fontWeight: '700'},
  linkFooter: {flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4},
  linkFooterText: {fontSize: 11, color: Colors.dark.textMuted},
  linkFooterDot: {fontSize: 11, color: Colors.dark.textMuted},

  // Link actions
  linkActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md, paddingTop: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.dark.border},
  actionBtn: {flexDirection: 'row', alignItems: 'center', gap: 4},
  actionBtnText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '500'},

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
  primaryBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  outlineBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    borderWidth: 1, borderColor: Colors.dark.border},
  outlineBtnText: {color: Colors.dark.textMuted, fontWeight: '600', fontSize: FontSize.md},
});
