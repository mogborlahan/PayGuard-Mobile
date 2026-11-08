import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View,
  Text,
  StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator,
  TextInput, Modal, FlatList,
} from 'react-native';
import {kycApi} from '../../api/kyc';
import {useAuth} from '../../context/AuthContext';
import {useNotice} from '../../context/NoticeContext';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {scoreTier} from '../../utils/score';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import type {ThemeTokens} from '../../theme';

const BANKS = [
  'Access Bank', 'Citibank', 'Ecobank', 'Fidelity Bank', 'First Bank',
  'First City Monument Bank (FCMB)', 'Globus Bank', 'GTBank', 'Heritage Bank',
  'Jaiz Bank', 'Keystone Bank', 'Kuda Bank', 'Moniepoint', 'OPay',
  'Polaris Bank', 'Providus Bank', 'Stanbic IBTC Bank', 'Standard Chartered',
  'Sterling Bank', 'Suntrust Bank', 'Titan Trust Bank', 'Union Bank',
  'United Bank for Africa (UBA)', 'Unity Bank', 'VFD Microfinance Bank',
  'Wema Bank', 'Zenith Bank',
];

interface KycStatusData {
  ninVerified?: boolean;
  phoneVerified?: boolean;
  faceMatched?: boolean;
  bvnVerified?: boolean;
  bvnVerificationRef?: string;
  trustScore?: number;
  kycStatus?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  hasEscrowId?: boolean;
  escrowId?: string;
  credentialVersion?: number;
  buyerTrustScore?: number;
}

function tierLabel(score: number): string {
  if (score >= 36) return 'Strong';
  if (score >= 28) return 'Good';
  if (score >= 15) return 'Fair';
  return 'Developing';
}

function tierColor(score: number): string {
  return scoreTier(score, 36, 28, 15).color;
}

function statusLabel(s: string | undefined): string {
  if (s === 'Verified') return 'Completed';
  if (s === 'Pending') return 'Pending';
  if (s === 'Rejected') return 'Rejected';
  return 'Incomplete';
}

export default function KycScreen({navigation}: any) {
  const {refreshProfile} = useAuth();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [status, setStatus] = useState<KycStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);

  // BVN form
  const [showBvnModal, setShowBvnModal] = useState(false);
  const [bvnNumber, setBvnNumber] = useState('');
  const [bvnSelfie, setBvnSelfie] = useState('');
  const [bvnSubmitting, setBvnSubmitting] = useState(false);
  // Explicit authorization: sending the BVN to a third-party identity partner must
  // be user-consented — the Verify BVN button stays disabled until this is ticked.
  const [bvnConsent, setBvnConsent] = useState(false);

  // Bank account form
  const [showBankModal, setShowBankModal] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBank, setSelectedBank] = useState('');
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [bankSubmitting, setBankSubmitting] = useState(false);
  // Explicit authorization: linking a payout account is sensitive — the Save Account
  // button stays disabled until this is ticked (mirrors the BVN consent gate).
  const [bankConsent, setBankConsent] = useState(false);
  const bankBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bottom-anchored notice — uses the app-wide modal (shared provider) so every
  // alert matches the rest of the app and errors show the app's error icon.
  const notice = useNotice();

  const mountedRef = useRef(true);

  function statusColor(s: string | undefined): string {
    if (s === 'Verified') return Colors.success;
    if (s === 'Pending') return Colors.warning;
    if (s === 'Rejected') return Colors.danger;
    return colors.textMuted;
  }

  const loadData = useCallback(async () => {
    try {
      const s = await kycApi.getStatus();
      if (mountedRef.current) {
        setStatus(s);
        setError(null);
        setDataLoaded(true);
      }
    } catch (e: any) {
      if (mountedRef.current) {
        setError(e?.message || 'Failed to load KYC data. Pull to retry.');
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    setLoading(true);
    loadData().finally(() => {
      if (mountedRef.current) setLoading(false);
    });
    return () => {mountedRef.current = false;};
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  // Single close path so every exit (cancel, Android back/overlay tap, success) resets the
  // form — consent must be freshly re-authorized each time the modal is opened.
  const closeBvnModal = useCallback(() => {
    setShowBvnModal(false);
    setBvnNumber('');
    setBvnSelfie('');
    setBvnConsent(false);
  }, []);

  const handleVerifyBvn = useCallback(async () => {
    // Defensive: the button is disabled until consent, but never trust state alone.
    if (!bvnConsent) {
      notice.info('Authorization required', 'Tick the consent box to authorize BVN verification');
      return;
    }
    if (!bvnNumber || bvnNumber.length !== 11) {
      notice.info('Check the BVN', 'BVN must be exactly 11 digits');
      return;
    }
    setBvnSubmitting(true);
    try {
      if (bvnSelfie.trim()) {
        await kycApi.verifyBvnWithFace(bvnNumber.trim(), bvnSelfie.trim());
      } else {
        await kycApi.verifyBvn(bvnNumber.trim());
      }
      notice.success('BVN Verified', 'Now add your bank account to complete KYC.', 'Add Bank Account', () => { setBankConsent(false); setShowBankModal(true); });
      closeBvnModal();
      await loadData();
      // Refresh the shared auth user so Dashboard/Profile reflect the new KYC state
      await refreshProfile();
    } catch {
      notice.error('BVN verification failed');
    } finally {
      setBvnSubmitting(false);
    }
  }, [bvnNumber, bvnSelfie, bvnConsent, closeBvnModal, loadData, refreshProfile, notice]);

  // Single close path so every exit (cancel, Android back/overlay tap, success) resets the
  // form — consent must be freshly re-authorized each time the modal is opened.
  const closeBankModal = useCallback(() => {
    setShowBankModal(false);
    setBankSearch('');
    setSelectedBank('');
    setBankPickerOpen(false);
    setAccountNumber('');
    setAccountName('');
    setBankConsent(false);
  }, []);

  const handleSetBankAccount = useCallback(async () => {
    // Defensive: the button is disabled until consent, but never trust state alone.
    if (!bankConsent) {
      notice.info('Authorization required', 'Tick the consent box to authorize saving your bank account');
      return;
    }
    if (!selectedBank) {
      notice.info('Select a Bank', 'Please select a bank before continuing.');
      return;
    }
    if (!accountNumber || accountNumber.length !== 10) {
      notice.info('Check the account number', 'Account number must be 10 digits');
      return;
    }
    setBankSubmitting(true);
    try {
      const res = await kycApi.setBankAccount(
        selectedBank,
        accountNumber.trim(),
        accountName.trim() || undefined,
      );
      const msg = res?.kycStatus === 'Verified'
        ? 'KYC complete! Your Escrow IDs are now active.'
        : 'Bank account saved!';
      notice.success(res?.kycStatus === 'Verified' ? 'KYC Complete' : 'Bank Saved', msg);
      closeBankModal();
      await loadData();
      // Refresh the shared auth user so Dashboard/Profile reflect Verified immediately
      await refreshProfile();
    } catch {
      notice.error('Couldn\u2019t save your bank account');
    } finally {
      setBankSubmitting(false);
    }
  }, [selectedBank, accountNumber, accountName, bankConsent, closeBankModal, loadData, refreshProfile, notice]);

  const filteredBanks = BANKS.filter(b =>
    b.toLowerCase().includes(bankSearch.trim().toLowerCase()),
  );

  const vs = status || {};
  const bvnVerified = vs.bvnVerified ?? null;
  const bankAdded = !!(vs.bankName && vs.bankAccountNumber);
  const buyerScore = vs.buyerTrustScore || vs.trustScore || 0;
  const tier = tierLabel(buyerScore);
  const tColor = tierColor(buyerScore);

  // Component-based verified fallback: a fully-verified account (BVN + payout bank account,
  // or Escrow IDs already disclosed) must NEVER render "Incomplete" when the stored kycStatus
  // is stale. Mirrors the backend self-heal (/auth/profile and /kyc/verification-status now
  // agree) and the Dashboard's escrow-ID fallback — covers lagging DB rows or cached responses.
  // One escrow identity per user — its presence means verification completed.
  const componentVerified =
    (vs.bvnVerified === true && bankAdded) ||
    vs.hasEscrowId === true ||
    !!vs.escrowId;
  const kycStatus = componentVerified ? 'Verified' : (vs.kycStatus || 'Incomplete');

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.loadingText}>Loading KYC data...</Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>

      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>KYC Verification</Text>
          <Text style={styles.subtitle}>Complete verification to unlock platform features</Text>
        </View>
      </View>

      {/* Error Banner */}
      {error && dataLoaded && (
        <View style={styles.errorBanner}>
          <Icons.AlertTriangle size={16} color={Colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Status Banner.
          The trust-standing badge is pinned to the top-right corner and the text column reserves
          room for it, instead of the two being flex siblings. As siblings, the longest description
          ("Some verifications rejected. Please resubmit.") took the width it wanted and pushed the
          badge across the text. Pinning it means every status renders the same way — the badge can
          never collide with the copy, however long that copy gets. */}
      <View style={styles.statusCard} testID="kyc-status-card">
        <View style={styles.tierBadge}>
          <Text style={[styles.tierText, {color: tColor}]} numberOfLines={1}>{tier}</Text>
          <Text style={styles.tierMetaLabel}>Trust Standing</Text>
        </View>
        <View style={styles.statusLeft}>
          <View style={styles.statusBadge}>
            <Icons.Shield size={24} color={statusColor(kycStatus)} />
          </View>
          <View style={styles.statusTextWrap}>
            <Text style={styles.statusLabel}>Status</Text>
            <Text style={[styles.statusValue, {color: statusColor(kycStatus)}]}>
              {statusLabel(kycStatus)}
            </Text>
            <Text style={styles.statusDesc}>
              {kycStatus === 'Verified'
                ? 'All verifications complete'
                : kycStatus === 'Pending'
                  ? 'Documents under review'
                  : kycStatus === 'Rejected'
                    ? 'Some verifications rejected. Please resubmit.'
                    : 'Complete verification to unlock platform features'}
            </Text>
          </View>
        </View>
      </View>

      {/* BVN Verification */}
      {bvnVerified === true ? (
        <View style={styles.card}>
          <View style={[styles.previewCard, {borderColor: Colors.successLight}]}>
            <View style={styles.previewLeft}>
              <View style={[styles.iconCircle, {backgroundColor: Colors.successLight}]}>
                <Icons.CheckCircle size={18} color={Colors.success} />
              </View>
              <View style={styles.previewInfo}>
                <Text style={styles.previewTitle}>BVN Verified</Text>
                <Text style={styles.previewDesc}>Ref: {vs.bvnVerificationRef || '-'}</Text>
              </View>
            </View>
            <View style={[styles.doneBadge, {backgroundColor: Colors.successLight}]}>
              <Text style={[styles.doneBadgeText, {color: Colors.success}]}>Done</Text>
            </View>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={styles.card}
          onPress={() => { setBvnConsent(false); setShowBvnModal(true); }} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel="Verify BVN">
          <View style={[styles.previewCard, {borderColor: Colors.warningLight}]}>
            <View style={styles.previewLeft}>
              <View style={[styles.iconCircle, {backgroundColor: Colors.warningLight}]}>
                <Icons.XCircle size={18} color={Colors.warning} />
              </View>
              <View style={styles.previewInfo}>
                <Text style={styles.previewTitle}>Verify BVN</Text>
                {/* Says only what the user has to do. The verification provider is our supplier,
                    not their concern, and naming it advertises who to attack; the points are an
                    internal scoring detail that just adds noise to a call to action. */}
                <Text style={styles.previewDesc}>
                  Verify your BVN to enable bank account setup
                </Text>
              </View>
            </View>
            <View style={[styles.pendingBadge, {backgroundColor: Colors.warningLight}]}>
              <Text style={[styles.pendingBadgeText, {color: Colors.warning}]}>Pending</Text>
            </View>
          </View>
        </TouchableOpacity>
      )}

      {/* Bank Account (only after BVN) */}
      {bvnVerified && (
        bankAdded ? (
          <View style={styles.card}>
            <View style={[styles.previewCard, {borderColor: Colors.successLight}]}>
              <View style={styles.previewLeft}>
                <View style={[styles.iconCircle, {backgroundColor: Colors.successLight}]}>
                  <Icons.CheckCircle size={18} color={Colors.success} />
                </View>
                <View style={styles.previewInfo}>
                  <Text style={styles.previewTitle}>{vs.bankName || 'Bank Account'}</Text>
                  <Text style={styles.previewDesc}>
                    ***{(vs.bankAccountNumber || '').slice(-4)}
                    {vs.bankAccountName ? ` (${vs.bankAccountName})` : ''}
                  </Text>
                </View>
              </View>
              <View style={[styles.doneBadge, {backgroundColor: Colors.successLight}]}>
                <Text style={[styles.doneBadgeText, {color: Colors.success}]}>Saved</Text>
              </View>
            </View>
          </View>
        ) : (
          <TouchableOpacity style={styles.card}
            onPress={() => { setBankConsent(false); setShowBankModal(true); }} activeOpacity={0.7}
            accessibilityRole="button" accessibilityLabel="Add payout bank account">
            <View style={[styles.previewCard, {borderColor: Colors.warningLight}]}>
              <View style={styles.previewLeft}>
                <View style={[styles.iconCircle, {backgroundColor: Colors.warningLight}]}>
                  <Icons.DollarSign size={18} color={Colors.warning} />
                </View>
                <View style={styles.previewInfo}>
                  <Text style={styles.previewTitle}>Add Payout Bank Account</Text>
                  <Text style={styles.previewDesc}>
                    Add your bank account to receive payouts
                  </Text>
                </View>
              </View>
              <View style={[styles.pendingBadge, {backgroundColor: Colors.warningLight}]}>
                <Text style={[styles.pendingBadgeText, {color: Colors.warning}]}>Setup</Text>
              </View>
            </View>
          </TouchableOpacity>
        )
      )}

      {/* Info Card */}
      <View style={styles.infoCard}>
        <View style={styles.infoIcon}>
          <Icons.Info size={16} color={colors.textMuted} />
        </View>
        <View>
          <Text style={styles.infoTitle}>Escrow IDs are shown on Profile</Text>
          <Text style={styles.infoText}>
            Once KYC is complete (Verified), your Escrow IDs (buyer + seller) will be visible on the Profile screen.
          </Text>
        </View>
      </View>

      {/* BVN Modal */}
      <Modal visible={showBvnModal} transparent animationType="slide" onRequestClose={closeBvnModal} accessibilityViewIsModal>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Icons.Shield size={22} color={Colors.accent} />
              <Text style={styles.modalTitle}>Verify BVN</Text>
            </View>
            <Text style={styles.modalDesc}>
              Enter your 11-digit BVN to verify your identity and enable payout bank account setup.
            </Text>

            <Text style={styles.inputLabel}>BVN (11 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="22123456781" keyboardType="number-pad" maxLength={11}
              value={bvnNumber} onChangeText={setBvnNumber} placeholderTextColor={colors.textMuted}
              accessibilityLabel="BVN, 11 digits" />

            <Text style={styles.inputLabel}>Selfie URL (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="https://example.com/selfie.jpg"
              autoCapitalize="none" autoCorrect={false} value={bvnSelfie} onChangeText={setBvnSelfie}
              placeholderTextColor={colors.textMuted} accessibilityLabel="Selfie URL, optional" />
            <Text style={styles.inputHint}>
              Providing a selfie enables face match liveness in a single API call (faster)
            </Text>

            <TouchableOpacity style={styles.consentBox} onPress={() => setBvnConsent(!bvnConsent)} activeOpacity={0.7}
              accessibilityRole="checkbox" accessibilityState={{checked: bvnConsent}}
              accessibilityLabel="Authorize PayGuard to verify my BVN via the identity partner">
              <View style={[styles.checkbox, bvnConsent && styles.checkboxChecked]}>
                {bvnConsent && <Text style={styles.checkboxMark}>✓</Text>}
              </View>
              <Text style={styles.consentText}>
                I authorize PayGuard to send my BVN to our identity partner to verify my identity and retrieve my name and bank details.
              </Text>
            </TouchableOpacity>
            {!bvnConsent && (
              <Text style={styles.consentHint}>Tick the box above to authorize BVN verification and continue</Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn}
                onPress={closeBvnModal}
                accessibilityRole="button" accessibilityLabel="Cancel BVN verification">
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, (bvnSubmitting || !bvnConsent) && styles.Opacity]}
                onPress={handleVerifyBvn} disabled={bvnSubmitting || !bvnConsent}
                accessibilityRole="button" accessibilityLabel="Verify BVN"
                accessibilityState={{disabled: bvnSubmitting || !bvnConsent, busy: bvnSubmitting}}>
                {bvnSubmitting ? (
                  <ActivityIndicator color={colors.onAccent} size="small"
                    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                ) : (
                  <>
                    <Icons.CheckCircle size={16} color={colors.onAccent} />
                    <Text style={styles.primaryBtnText}>Verify BVN</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bank Account Modal */}
      <Modal visible={showBankModal} transparent animationType="slide" onRequestClose={closeBankModal} accessibilityViewIsModal>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Icons.DollarSign size={22} color={Colors.accent} />
              <Text style={styles.modalTitle}>Add Payout Bank Account</Text>
            </View>
            <Text style={styles.modalDesc}>
              Add your bank account to receive payouts. The name on this account MUST match your verified BVN/NIN name.
            </Text>

            <Text style={styles.inputLabel}>Bank Name *</Text>
            <View style={styles.bankFieldWrap}>
              <TextInput style={[styles.modalInput, styles.bankFieldInput]} placeholder="Select or search your bank..."
                value={bankSearch} onChangeText={setBankSearch}
                accessibilityLabel="Select or search your bank"
                onFocus={() => {
                  if (bankBlurTimer.current) {
                    clearTimeout(bankBlurTimer.current);
                    bankBlurTimer.current = null;
                  }
                  setBankPickerOpen(true);
                }}
                onBlur={() => {
                  bankBlurTimer.current = setTimeout(() => setBankPickerOpen(false), 150);
                }}
                placeholderTextColor={colors.textMuted} />
              <View style={styles.bankFieldChevron} pointerEvents="none">
                <Icons.ChevronDown size={16} color={colors.textMuted} />
              </View>
            </View>
            {bankPickerOpen && (
              <FlatList
                style={styles.pickerScroll}
                data={filteredBanks}
                keyExtractor={(bank: string) => bank}
                initialNumToRender={15}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <View style={styles.pickerEmpty}>
                    <Text style={styles.pickerEmptyText}>Not found — no bank matches "{bankSearch}"</Text>
                  </View>
                }
                renderItem={({item}) => (
                  <TouchableOpacity key={item}
                    style={[styles.pickerItem, selectedBank === item && styles.pickerItemActive]}
                    onPress={() => { setSelectedBank(item); setBankSearch(item); setBankPickerOpen(false); }}
                    accessibilityRole="button" accessibilityState={{selected: selectedBank === item}}
                    accessibilityLabel={`Select bank: ${item}`}>
                    <Text style={[styles.pickerItemText, selectedBank === item && styles.pickerItemTextActive]}>
                      {item}
                    </Text>
                    {selectedBank === item && <Icons.Check size={14} color={Colors.accent} />}
                  </TouchableOpacity>
                )}
              />
            )}

            <Text style={styles.inputLabel}>Account Number * (10 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="0123456789" keyboardType="number-pad" maxLength={10}
              value={accountNumber} onChangeText={setAccountNumber} placeholderTextColor={colors.textMuted}
              accessibilityLabel="Account number, 10 digits" />

            <Text style={styles.inputLabel}>Account Holder Name (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="John Doe" value={accountName}
              onChangeText={setAccountName} placeholderTextColor={colors.textMuted}
              accessibilityLabel="Account holder name" />

            <TouchableOpacity style={styles.consentBox} onPress={() => setBankConsent(!bankConsent)} activeOpacity={0.7}
              accessibilityRole="checkbox" accessibilityState={{checked: bankConsent}}
              accessibilityLabel="Authorize PayGuard to verify and store my payout bank account">
              <View style={[styles.checkbox, bankConsent && styles.checkboxChecked]}>
                {bankConsent && <Text style={styles.checkboxMark}>✓</Text>}
              </View>
              <Text style={styles.consentText}>
                I authorize PayGuard to verify and store my payout bank account details.
              </Text>
            </TouchableOpacity>
            {!bankConsent && (
              <Text style={styles.consentHint}>Tick the box above to authorize saving your bank account</Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn}
                onPress={closeBankModal}
                accessibilityRole="button" accessibilityLabel="Cancel bank account">
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, (bankSubmitting || !bankConsent) && styles.Opacity]}
                onPress={handleSetBankAccount} disabled={bankSubmitting || !bankConsent}
                accessibilityRole="button" accessibilityLabel="Save bank account"
                accessibilityState={{disabled: bankSubmitting || !bankConsent, busy: bankSubmitting}}>
                {bankSubmitting ? (
                  <ActivityIndicator color={colors.onAccent} size="small"
                    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                ) : (
                  <>
                    <Icons.CheckCircle size={16} color={colors.onAccent} />
                    <Text style={styles.primaryBtnText}>Save Account</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  Opacity: { opacity: 0.6 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  center: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg},
  loadingText: {color: colors.textMuted, fontSize: FontSize.md, marginTop: Spacing.md},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 18},

  // Error
  errorBanner: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  errorText: {color: Colors.danger, fontSize: FontSize.sm, fontWeight: '500', flex: 1},

  // Status banner
  statusCard: {position: 'relative', backgroundColor: colors.surface, borderWidth: 1,
    borderColor: colors.border, borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg, overflow: 'hidden'},
  // 104 leaves the text column clear of the pinned badge, which is as wide as the longest tier
  // name ("Developing", 14px bold ≈ 88px). Keep the two in step if the tier names change.
  statusLeft: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, paddingRight: 104, overflow: 'hidden'},
  statusTextWrap: {flex: 1, minWidth: 0, overflow: 'hidden'},
  statusBadge: {width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center'},
  statusLabel: {fontSize: FontSize.xs, color: colors.textMuted, fontWeight: '500'},
  statusValue: {fontSize: FontSize.lg, fontWeight: '700'},
  statusDesc: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 1, lineHeight: 15},
  tierBadge: {position: 'absolute', top: Spacing.xl, right: Spacing.xl, alignItems: 'flex-end'},
  tierText: {fontSize: FontSize.md, fontWeight: '700'},
  tierMetaLabel: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 1},

  // Cards
  card: {marginBottom: Spacing.sm},
  previewCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, flexDirection: 'row', alignItems: 'center'},
  previewLeft: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  iconCircle: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center'},
  previewInfo: {flex: 1},
  previewTitle: {fontSize: FontSize.md, fontWeight: '600', color: colors.text},
  previewDesc: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 2, lineHeight: 16},
  doneBadge: {borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8},
  doneBadgeText: {fontSize: FontSize.xs2, fontWeight: '600'},
  pendingBadge: {borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8},
  pendingBadgeText: {fontSize: FontSize.xs2, fontWeight: '600'},

  // Info
  infoCard: {flexDirection: 'row', gap: Spacing.md, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md,
    padding: Spacing.lg, marginTop: Spacing.xl, alignItems: 'flex-start'},
  infoIcon: {marginTop: 2},
  infoTitle: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, marginBottom: 2},
  infoText: {fontSize: FontSize.xs, color: colors.textSecondary, lineHeight: 18},

  // Modals
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end'},
  modal: {backgroundColor: colors.surface, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, maxHeight: '80%'},
  modalHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm},
  modalTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, flex: 1},
  modalDesc: {fontSize: FontSize.sm, color: colors.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  inputLabel: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, marginBottom: 6, marginTop: Spacing.md},
  modalInput: {backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md, marginBottom: Spacing.sm},
  inputHint: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: -4, marginBottom: Spacing.sm},
  consentBox: {flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.sm},
  checkbox: {width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', marginTop: 1},
  checkboxChecked: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  checkboxMark: {color: colors.onAccent, fontSize: FontSize.sm, fontWeight: '800'},
  consentText: {flex: 1, fontSize: FontSize.xs, color: colors.textSecondary, lineHeight: 17},
  consentHint: {fontSize: FontSize.xs, color: colors.textMuted, textAlign: 'center', marginTop: 6},
  modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.md, marginTop: Spacing.lg},
  cancelBtn: {paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',},
  cancelBtnText: {color: colors.textMuted, fontSize: FontSize.md, fontWeight: '500',
    textAlign: 'center',},
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6,
    justifyContent: 'center',
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,},
  primaryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  bankFieldWrap: {position: 'relative'},
  bankFieldInput: {paddingRight: 40},
  bankFieldChevron: {position: 'absolute', right: Spacing.md, top: 0, bottom: 0, justifyContent: 'center'},
  pickerScroll: {maxHeight: 160, backgroundColor: colors.bg, borderRadius: Radius.md, marginBottom: Spacing.sm},
  pickerItem: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border},
  pickerItemActive: {backgroundColor: Colors.accentLight},
  pickerItemText: {fontSize: FontSize.sm, color: colors.textSecondary,
    textAlign: 'center',},
  pickerItemTextActive: {color: Colors.accent, fontWeight: '600'},
  pickerEmpty: {padding: Spacing.lg, alignItems: 'center'},
  pickerEmptyText: {color: colors.textMuted, fontSize: FontSize.xs},
});
