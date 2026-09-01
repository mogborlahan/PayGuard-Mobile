import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View,
  Text,
  StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, ActivityIndicator,
  TextInput, Modal,
} from 'react-native';
import {kycApi} from '../../api/kyc';
import {getErrorMessage} from '../../api/client';
import {useAuth} from '../../context/AuthContext';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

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
  buyerEscrowId?: string;
  buyerTrustScore?: number;
}

function tierLabel(score: number): string {
  if (score >= 36) return 'Strong';
  if (score >= 28) return 'Good';
  if (score >= 15) return 'Fair';
  return 'Developing';
}

function tierColor(score: number): string {
  if (score >= 36) return '#22c55e';
  if (score >= 28) return '#14b8a6';
  if (score >= 15) return '#f59e0b';
  return '#f87171';
}

function statusLabel(s: string | undefined): string {
  if (s === 'Verified') return 'Completed';
  if (s === 'Pending') return 'Pending';
  if (s === 'Rejected') return 'Rejected';
  return 'Incomplete';
}

function statusColor(s: string | undefined): string {
  if (s === 'Verified') return Colors.success;
  if (s === 'Pending') return Colors.warning;
  if (s === 'Rejected') return Colors.danger;
  return Colors.dark.textMuted;
}

export default function KycScreen({navigation}: any) {
  const {refreshProfile} = useAuth();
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

  // Bottom-anchored notice (replaces native Android Alert.alert toasts) — mirrors
  // the style of the inner modal sheet (bottom-anchored, surface card, icon header).
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    title: string;
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const closeNotice = useCallback(() => setNotice(null), []);

  const mountedRef = useRef(true);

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
      setNotice({type: 'error', title: 'Authorization required', message: 'Tick the consent box to authorize BVN verification'});
      return;
    }
    if (!bvnNumber || bvnNumber.length !== 11) {
      setNotice({type: 'error', title: 'Error', message: 'BVN must be exactly 11 digits'});
      return;
    }
    setBvnSubmitting(true);
    try {
      if (bvnSelfie.trim()) {
        await kycApi.verifyBvnWithFace(bvnNumber.trim(), bvnSelfie.trim());
      } else {
        await kycApi.verifyBvn(bvnNumber.trim());
      }
      setNotice({
        type: 'success',
        title: 'BVN Verified',
        message: 'Now add your bank account to complete KYC.',
        actionLabel: 'Add Bank Account',
        onAction: () => { setBankConsent(false); setShowBankModal(true); },
      });
      closeBvnModal();
      await loadData();
      // Refresh the shared auth user so Dashboard/Profile reflect the new KYC state
      await refreshProfile();
    } catch (err: any) {
      setNotice({type: 'error', title: 'Error', message: err?.message || 'BVN verification failed'});
    } finally {
      setBvnSubmitting(false);
    }
  }, [bvnNumber, bvnSelfie, bvnConsent, closeBvnModal, loadData, refreshProfile]);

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
      setNotice({type: 'error', title: 'Authorization required', message: 'Tick the consent box to authorize saving your bank account'});
      return;
    }
    if (!selectedBank) {
      setNotice({type: 'error', title: 'Select a Bank', message: 'Please select a bank before continuing.'});
      return;
    }
    if (!accountNumber || accountNumber.length !== 10) {
      setNotice({type: 'error', title: 'Error', message: 'Account number must be 10 digits'});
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
      setNotice({type: 'success', title: res?.kycStatus === 'Verified' ? 'KYC Complete' : 'Bank Saved', message: msg});
      closeBankModal();
      await loadData();
      // Refresh the shared auth user so Dashboard/Profile reflect Verified immediately
      await refreshProfile();
    } catch (err: any) {
      setNotice({type: 'error', title: 'Error', message: getErrorMessage(err) || 'Failed to save bank account'});
    } finally {
      setBankSubmitting(false);
    }
  }, [selectedBank, accountNumber, accountName, bankConsent, closeBankModal, loadData, refreshProfile]);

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
  const componentVerified =
    (vs.bvnVerified === true && bankAdded) ||
    vs.hasEscrowId === true ||
    !!vs.escrowId ||
    !!vs.buyerEscrowId;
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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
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

      {/* Status Banner */}
      <View style={styles.statusCard}>
        <View style={styles.statusLeft}>
          <View style={styles.statusBadge}>
            <Icons.Shield size={24} color={statusColor(kycStatus)} />
          </View>
          <View>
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
        <View style={styles.tierBadge}>
          <Text style={[styles.tierText, {color: tColor}]}>{tier}</Text>
          <View style={styles.tierMeta}>
            <Text style={styles.tierMetaLabel}>Trust</Text>
            <Text style={styles.tierMetaLabel}>Standing</Text>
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
          onPress={() => { setBvnConsent(false); setShowBvnModal(true); }} activeOpacity={0.7}>
          <View style={[styles.previewCard, {borderColor: Colors.warningLight}]}>
            <View style={styles.previewLeft}>
              <View style={[styles.iconCircle, {backgroundColor: Colors.warningLight}]}>
                <Icons.XCircle size={18} color={Colors.warning} />
              </View>
              <View style={styles.previewInfo}>
                <Text style={styles.previewTitle}>Verify BVN</Text>
                <Text style={styles.previewDesc}>
                  {bvnVerified === null
                    ? 'Verify your BVN to enable bank account setup'
                    : 'Verify your BVN via Prembly (+10 pts) to enable bank account setup'}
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
            onPress={() => { setBankConsent(false); setShowBankModal(true); }} activeOpacity={0.7}>
            <View style={[styles.previewCard, {borderColor: Colors.warningLight}]}>
              <View style={styles.previewLeft}>
                <View style={[styles.iconCircle, {backgroundColor: Colors.warningLight}]}>
                  <Icons.DollarSign size={18} color={Colors.warning} />
                </View>
                <View style={styles.previewInfo}>
                  <Text style={styles.previewTitle}>Add Payout Bank Account</Text>
                  <Text style={styles.previewDesc}>
                    Add your bank account to receive payouts (+5 pts)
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
          <Icons.Info size={16} color={Colors.dark.textMuted} />
        </View>
        <View>
          <Text style={styles.infoTitle}>Escrow IDs are shown on Profile</Text>
          <Text style={styles.infoText}>
            Once KYC is complete (Verified), your Escrow IDs (buyer + seller) will be visible on the Profile screen.
          </Text>
        </View>
      </View>

      {/* BVN Modal */}
      <Modal visible={showBvnModal} transparent animationType="slide" onRequestClose={closeBvnModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Icons.Shield size={22} color={Colors.accent} />
              <Text style={styles.modalTitle}>Verify BVN</Text>
            </View>
            <Text style={styles.modalDesc}>
              Enter your 11-digit BVN to verify your bank account via Prembly. This adds +10 to your trust score and enables payout bank account setup.
            </Text>

            <Text style={styles.inputLabel}>BVN (11 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="22123456781" keyboardType="number-pad" maxLength={11}
              value={bvnNumber} onChangeText={setBvnNumber} placeholderTextColor={Colors.dark.textMuted} />

            <Text style={styles.inputLabel}>Selfie URL (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="https://example.com/selfie.jpg"
              autoCapitalize="none" autoCorrect={false} value={bvnSelfie} onChangeText={setBvnSelfie}
              placeholderTextColor={Colors.dark.textMuted} />
            <Text style={styles.inputHint}>
              Providing a selfie enables face match liveness in a single API call (faster)
            </Text>

            <TouchableOpacity style={styles.consentBox} onPress={() => setBvnConsent(!bvnConsent)} activeOpacity={0.7}>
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
                onPress={closeBvnModal}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, (bvnSubmitting || !bvnConsent) && {opacity: 0.6}]}
                onPress={handleVerifyBvn} disabled={bvnSubmitting || !bvnConsent}>
                {bvnSubmitting ? (
                  <ActivityIndicator color="#000" size="small" />
                ) : (
                  <>
                    <Icons.CheckCircle size={16} color="#000" />
                    <Text style={styles.primaryBtnText}>Verify BVN</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bank Account Modal */}
      <Modal visible={showBankModal} transparent animationType="slide" onRequestClose={closeBankModal}>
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
                placeholderTextColor={Colors.dark.textMuted} />
              <View style={styles.bankFieldChevron} pointerEvents="none">
                <Icons.ChevronDown size={16} color={Colors.dark.textMuted} />
              </View>
            </View>
            {bankPickerOpen && (
              <ScrollView style={styles.pickerScroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {filteredBanks.map(bank => (
                  <TouchableOpacity key={bank}
                    style={[styles.pickerItem, selectedBank === bank && styles.pickerItemActive]}
                    onPress={() => { setSelectedBank(bank); setBankSearch(bank); setBankPickerOpen(false); }}>
                    <Text style={[styles.pickerItemText, selectedBank === bank && styles.pickerItemTextActive]}>
                      {bank}
                    </Text>
                    {selectedBank === bank && <Icons.Check size={14} color={Colors.accent} />}
                  </TouchableOpacity>
                ))}
                {filteredBanks.length === 0 && (
                  <View style={styles.pickerEmpty}>
                    <Text style={styles.pickerEmptyText}>Not found — no bank matches "{bankSearch}"</Text>
                  </View>
                )}
              </ScrollView>
            )}

            <Text style={styles.inputLabel}>Account Number * (10 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="0123456789" keyboardType="number-pad" maxLength={10}
              value={accountNumber} onChangeText={setAccountNumber} placeholderTextColor={Colors.dark.textMuted} />

            <Text style={styles.inputLabel}>Account Holder Name (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="John Doe" value={accountName}
              onChangeText={setAccountName} placeholderTextColor={Colors.dark.textMuted} />

            <TouchableOpacity style={styles.consentBox} onPress={() => setBankConsent(!bankConsent)} activeOpacity={0.7}>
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
                onPress={closeBankModal}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, (bankSubmitting || !bankConsent) && {opacity: 0.6}]}
                onPress={handleSetBankAccount} disabled={bankSubmitting || !bankConsent}>
                {bankSubmitting ? (
                  <ActivityIndicator color="#000" size="small" />
                ) : (
                  <>
                    <Icons.CheckCircle size={16} color="#000" />
                    <Text style={styles.primaryBtnText}>Save Account</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bottom-anchored notice (replaces native Alert.alert toasts) */}
      <Modal visible={notice !== null} transparent animationType="slide" onRequestClose={closeNotice}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              {notice?.type === 'success'
                ? <Icons.CheckCircle size={22} color={Colors.success} />
                : <Icons.AlertTriangle size={22} color={Colors.danger} />}
              <Text style={styles.modalTitle}>{notice?.title}</Text>
            </View>
            <Text style={styles.modalDesc}>{notice?.message}</Text>
            <View style={styles.modalActions}>
              {notice?.actionLabel && (
                <TouchableOpacity style={styles.cancelBtn} onPress={() => { const a = notice?.onAction; closeNotice(); a?.(); }}>
                  <Text style={styles.cancelBtnText}>Later</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.primaryBtn}
                onPress={() => { const a = notice?.onAction; closeNotice(); a?.(); }}>
                <Icons.CheckCircle size={16} color="#000" />
                <Text style={styles.primaryBtnText}>{notice?.actionLabel || 'Got It'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  center: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.dark.bg},
  loadingText: {color: Colors.dark.textMuted, fontSize: FontSize.md, marginTop: Spacing.md},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text},
  subtitle: {fontSize: FontSize.sm, color: Colors.dark.textMuted, marginTop: 2, lineHeight: 18},

  // Error
  errorBanner: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  errorText: {color: Colors.danger, fontSize: FontSize.sm, fontWeight: '500', flex: 1},

  // Status banner
  statusCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  statusLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1},
  statusBadge: {width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center'},
  statusLabel: {fontSize: FontSize.xs, color: Colors.dark.textMuted, fontWeight: '500'},
  statusValue: {fontSize: FontSize.lg, fontWeight: '700'},
  statusDesc: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 1, lineHeight: 15},
  tierBadge: {flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.dark.surfaceHover, borderRadius: Radius.md, paddingVertical: 6, paddingHorizontal: Spacing.md},
  tierText: {fontSize: FontSize.md, fontWeight: '700'},
  tierMeta: {},
  tierMetaLabel: {fontSize: 9, color: Colors.dark.textMuted, lineHeight: 11, textAlign: 'right'},

  // Cards
  card: {marginBottom: Spacing.sm},
  previewCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, flexDirection: 'row', alignItems: 'center'},
  previewLeft: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  iconCircle: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center'},
  previewInfo: {flex: 1},
  previewTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.dark.text},
  previewDesc: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: 2, lineHeight: 16},
  doneBadge: {borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8},
  doneBadgeText: {fontSize: 11, fontWeight: '600'},
  pendingBadge: {borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8},
  pendingBadgeText: {fontSize: 11, fontWeight: '600'},

  // Info
  infoCard: {flexDirection: 'row', gap: Spacing.md, backgroundColor: Colors.dark.surface,
    borderWidth: 1, borderColor: Colors.dark.border, borderRadius: Radius.md,
    padding: Spacing.lg, marginTop: Spacing.xl, alignItems: 'flex-start'},
  infoIcon: {marginTop: 2},
  infoTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.text, marginBottom: 2},
  infoText: {fontSize: FontSize.xs, color: Colors.dark.textSecondary, lineHeight: 18},

  // Modals
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end'},
  modal: {backgroundColor: Colors.dark.surface, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, maxHeight: '80%'},
  modalHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm},
  modalTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.dark.text, flex: 1},
  modalDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  inputLabel: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.text, marginBottom: 6, marginTop: Spacing.md},
  modalInput: {backgroundColor: Colors.dark.bg, borderWidth: 1.5, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md, marginBottom: Spacing.sm},
  inputHint: {fontSize: 11, color: Colors.dark.textMuted, marginTop: -4, marginBottom: Spacing.sm},
  consentBox: {flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: Colors.dark.bg, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.sm},
  checkbox: {width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: Colors.dark.border,
    alignItems: 'center', justifyContent: 'center', marginTop: 1},
  checkboxChecked: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  checkboxMark: {color: '#000', fontSize: 13, fontWeight: '800'},
  consentText: {flex: 1, fontSize: FontSize.xs, color: Colors.dark.textSecondary, lineHeight: 17},
  consentHint: {fontSize: FontSize.xs, color: Colors.dark.textMuted, textAlign: 'center', marginTop: 6},
  modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.md, marginTop: Spacing.lg},
  cancelBtn: {paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',},
  cancelBtnText: {color: Colors.dark.textMuted, fontSize: FontSize.md, fontWeight: '500',
    textAlign: 'center',},
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6,
    justifyContent: 'center',},
  primaryBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  bankFieldWrap: {position: 'relative'},
  bankFieldInput: {paddingRight: 40},
  bankFieldChevron: {position: 'absolute', right: Spacing.md, top: 0, bottom: 0, justifyContent: 'center'},
  pickerScroll: {maxHeight: 160, backgroundColor: Colors.dark.bg, borderRadius: Radius.md, marginBottom: Spacing.sm},
  pickerItem: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  pickerItemActive: {backgroundColor: Colors.accentLight},
  pickerItemText: {fontSize: FontSize.sm, color: Colors.dark.textSecondary,
    textAlign: 'center',},
  pickerItemTextActive: {color: Colors.accent, fontWeight: '600'},
  pickerEmpty: {padding: Spacing.lg, alignItems: 'center'},
  pickerEmptyText: {color: Colors.dark.textMuted, fontSize: FontSize.xs},
});
