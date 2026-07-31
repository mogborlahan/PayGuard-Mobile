import React, {useState, useEffect, useRef} from 'react';
import {View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, Modal, Alert, ActivityIndicator} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {trustScoreApi} from '../../api/trustScore';
import {kycApi} from '../../api/kyc';
import {TrustScoreSelfViewResponse} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

function formatEscrowId(id?: string | null): string {
  if (!id) return '-';
  const cleaned = id.replace(/-/g, '');
  if (cleaned.length >= 9) {
    return cleaned.substring(0, 4) + '-' + cleaned.substring(4, 8) + '-' + cleaned[8];
  }
  return cleaned;
}

function tierColor(tier?: string): string {
  if (tier === 'Excellent') return Colors.success;
  if (tier === 'Strong') return Colors.success;
  if (tier === 'Good') return Colors.info;
  if (tier === 'Fair') return Colors.warning;
  return Colors.danger;
}

export default function ProfileScreen({navigation}: any) {
  const {user, changePassword, stepUpInitiate, stepUpVerify, logoutAll, refreshProfile, activeRole} = useAuth();
  const toast = useToast();
  const [trustData, setTrustData] = useState<TrustScoreSelfViewResponse | null>(null);
  const [kycStatus, setKycStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  // Change Password Modal
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdLoading, setPwdLoading] = useState(false);

  // Step-Up Auth Modal
  const [showStepUpModal, setShowStepUpModal] = useState(false);
  const [stepUpToken, setStepUpToken] = useState('');
  const [stepUpOtp, setStepUpOtp] = useState('');
  const [stepUpSentTo, setStepUpSentTo] = useState('');
  const [stepUpLoading, setStepUpLoading] = useState(false);
  const [stepUpPhase, setStepUpPhase] = useState<'initiate' | 'verify'>('initiate');

  // Verify Email Modal
  const [showVerifyEmailModal, setShowVerifyEmailModal] = useState(false);
  const [verifyOtp, setVerifyOtp] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const {verifyEmail: verifyEmailAction} = useAuth();

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const [t, k] = await Promise.all([
          trustScoreApi.getMyTrustScore(),
          kycApi.getStatus().catch(() => null),
        ]);
        if (mountedRef.current) { setTrustData(t); setKycStatus(k); }
      } catch {}
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, []);

  const trustBand = trustData?.standingTier || 'N/A';
  const bandColorValue = tierColor(trustBand);
  // rawKycStatus stays empty when the status genuinely hasn't loaded yet, so the
  // backend-escrow-ID fallback below only applies then — parity with the web app.
  // kycStatusText keeps the 'Incomplete' display fallback for the status card.
  const rawKycStatus = kycStatus?.kycStatus || user?.kycStatus || '';
  const kycStatusText = rawKycStatus || 'Incomplete';
  const isVerified = rawKycStatus === 'Verified';

  // §EscrowId disclosure: Escrow IDs are only shown once verification is complete
  // (BVN verified + payout bank account). Backend withholds them until then;
  // this check also blocks any stale cached IDs on the client.
  // A backend-returned escrow ID is authoritative (backend only returns it when
  // verified), so its presence counts as verified even if kycStatus hasn't loaded.
  const hasBackendEscrow = !!(kycStatus?.escrowId || user?.kycEscrowId) || !!(kycStatus?.buyerEscrowId || user?.buyerEscrowId);
  // Backend-returned escrow ID is authoritative only when status hasn't loaded yet
  // (empty); any known non-verified status blocks stale cached IDs — parity with web.
  const escrowIdsVisible = isVerified || (!rawKycStatus && hasBackendEscrow);
  const verifiedEscrowIds = escrowIdsVisible ? (kycStatus?.escrowId || user?.kycEscrowId) : null;
  const verifiedBuyerEscrowIds = escrowIdsVisible ? (kycStatus?.buyerEscrowId || user?.buyerEscrowId) : null;
  const sellerEscrowId = formatEscrowId(verifiedEscrowIds);
  const buyerEscrowId = formatEscrowId(verifiedBuyerEscrowIds);
  const isBuyerView = activeRole === 'Buyer';
  const displayId = isBuyerView ? buyerEscrowId : sellerEscrowId;
  const displayLabel = isBuyerView ? 'Buyer EscrowID' : 'Seller EscrowID';
  const hasDisplayEscrow = isBuyerView ? buyerEscrowId !== '-' : sellerEscrowId !== '-';

  const handleChangePassword = async () => {
    if (!currPwd) { toast.warning('Enter current password'); return; }
    if (!newPwd || newPwd.length < 8) { toast.warning('New password must be at least 8 characters'); return; }
    if (newPwd !== confirmPwd) { toast.warning('Passwords do not match'); return; }
    setPwdLoading(true);
    const err = await changePassword(currPwd, newPwd);
    setPwdLoading(false);
    if (err) { toast.error(err); return; }
    toast.success('Password changed successfully');
    setShowPwdModal(false);
    setCurrPwd(''); setNewPwd(''); setConfirmPwd('');
  };

  const handleStepUpInitiate = async () => {
    setStepUpLoading(true);
    const res = await stepUpInitiate();
    setStepUpLoading(false);
    if (typeof res === 'string') { toast.error(res); return; }
    setStepUpToken(res.stepUpToken);
    setStepUpSentTo(res.sentTo);
    setStepUpPhase('verify');
  };

  const handleStepUpVerify = async () => {
    if (!stepUpOtp.trim()) { toast.warning('Enter the OTP'); return; }
    setStepUpLoading(true);
    const err = await stepUpVerify(stepUpToken, stepUpOtp.trim());
    setStepUpLoading(false);
    if (err) { toast.error(err); return; }
    toast.success('Verified successfully');
    setShowStepUpModal(false);
    setStepUpPhase('initiate');
    setStepUpOtp('');
    try {
      await kycApi.rotateEscrowId();
      toast.success('Escrow ID rotated');
      await refreshProfile();
    } catch { toast.error('Failed to rotate Escrow ID'); }
  };

  const handleVerifyEmail = async () => {
    if (!verifyOtp.trim()) { toast.warning('Enter the OTP'); return; }
    setVerifyLoading(true);
    const err = await verifyEmailAction(user?.email || '', verifyOtp.trim());
    setVerifyLoading(false);
    if (err) { toast.error(err); return; }
    toast.success('Email verified');
    setShowVerifyEmailModal(false);
    setVerifyOtp('');
    await refreshProfile();
  };

  const handleLogoutAll = () => {
    Alert.alert('Logout All Devices', 'This will sign you out from all devices. Continue?', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Logout All', style: 'destructive', onPress: async () => {
        const err = await logoutAll();
        if (err) toast.error(err);
      }},
    ]);
  };

  const handleRotateEscrowId = () => {
    if (!hasDisplayEscrow) { toast.warning('No Escrow ID to rotate'); return; }
    setShowStepUpModal(true);
    setStepUpPhase('initiate');
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.loadingText}>Loading profile...</Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Profile</Text>
          <Text style={styles.subtitle}>Your account details and settings</Text>
        </View>
        <TouchableOpacity onPress={() => { setLoading(true); Promise.all([trustScoreApi.getMyTrustScore(), kycApi.getStatus().catch(() => null)]).then(([t, k]) => { if (mountedRef.current) { setTrustData(t); setKycStatus(k); } }).finally(() => { if (mountedRef.current) setLoading(false); })}} style={styles.refreshBtn}>
          <Icons.Refresh size={18} color={Colors.accent} />
        </TouchableOpacity>
      </View>

      {/* Profile Header */}
      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {((user?.firstName?.[0] || '') + (user?.lastName?.[0] || '')).toUpperCase() || 'U'}
          </Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.profileName}>
            {((user?.firstName || '') + ' ' + (user?.lastName || '')).trim() || user?.email || 'User'}
          </Text>
          {user?.username && <Text style={styles.profileUsername}>@{user.username}</Text>}
          <View style={styles.roleBadge}>
            <Icons.Shield size={12} color={activeRole === 'Seller' ? Colors.accent : Colors.info} />
            <Text style={[styles.roleBadgeText, {color: activeRole === 'Seller' ? Colors.accent : Colors.info}]}>
              {activeRole || 'Buyer'}
            </Text>
          </View>
        </View>
      </View>

      {/* KYC Status Card */}
      <TouchableOpacity style={[styles.statusCard, isVerified && styles.statusCardVerified]}
        onPress={() => navigation.navigate('More', {screen: 'Kyc'})}>
        <View style={styles.statusCardRow}>
          <View style={[styles.statusIcon, {backgroundColor: isVerified ? Colors.successLight : Colors.warningLight}]}>
            {isVerified
              ? <Icons.CheckCircle size={20} color={Colors.success} />
              : <Icons.AlertTriangle size={20} color={Colors.warning} />
            }
          </View>
          <View style={styles.statusCardInfo}>
            <Text style={styles.statusCardTitle}>KYC Status</Text>
            <Text style={[styles.statusCardValue, {color: isVerified ? Colors.success : Colors.warning}]}>
              {kycStatusText}
            </Text>
          </View>
          <Icons.ChevronRight size={18} color={Colors.dark.textMuted} />
        </View>
      </TouchableOpacity>

      {/* Trust Score Card */}
      <View style={styles.trustCard}>
        <View style={styles.trustRow}>
          <View style={[styles.trustCircle, {borderColor: bandColorValue}]}>
            <Text style={[styles.trustScoreValue, {color: bandColorValue}]}>{trustData?.totalCompletedTransactions || 0}</Text>
          </View>
          <View style={styles.trustInfo}>
            <Text style={styles.trustLabel}>Standing</Text>
            <Text style={[styles.trustBand, {color: bandColorValue}]}>{trustBand}</Text>
            <Text style={styles.trustSub}>{trustData?.experienceLabel || 'N/A'} · {trustData?.trend || 'Stable'}</Text>
          </View>
        </View>
      </View>

      {/* Escrow IDs Section */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Escrow IDs</Text>
        <View style={styles.escrowBox}>
          {hasDisplayEscrow ? (
            <View style={styles.escrowRow}>
              <View style={styles.escrowInfo}>
                <Text style={styles.escrowLabel}>{displayLabel}</Text>
                <Text style={styles.escrowIdText}>{displayId}</Text>
              </View>
              <View style={styles.escrowActions}>
                <TouchableOpacity style={styles.escrowActionBtn} onPress={() => {
                  Alert.alert('Copied', displayId);
                }}>
                  <Icons.Copy size={14} color={Colors.accent} />
                  <Text style={styles.escrowActionText}>Copy</Text>
                </TouchableOpacity>
                {isBuyerView && (
                  <TouchableOpacity style={[styles.escrowActionBtn, styles.rotateBtn]} onPress={handleRotateEscrowId}>
                    <Icons.Refresh size={14} color={Colors.warning} />
                    <Text style={[styles.escrowActionText, {color: Colors.warning}]}>Rotate</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.escrowEmpty}>
              <Icons.Shield size={24} color={Colors.dark.textMuted} />
              <Text style={styles.escrowEmptyText}>No Escrow ID assigned yet</Text>
              <Text style={styles.escrowEmptySub}>Complete KYC verification to receive your Escrow ID</Text>
            </View>
          )}
          <Text style={styles.escrowHint}>
            {isBuyerView
              ? 'Your Buyer Escrow ID can be rotated if compromised. Share it for payment link lookups.'
              : 'Share your Seller Escrow ID for payment link lookups.'}
          </Text>
          {/* Show the other Escrow ID too */}
          {hasDisplayEscrow && (isBuyerView ? sellerEscrowId !== '-' : buyerEscrowId !== '-') && (
            <View style={styles.escrowOtherRow}>
              <Text style={styles.escrowOtherLabel}>{isBuyerView ? 'Seller EscrowID' : 'Buyer EscrowID'}</Text>
              <Text style={styles.escrowOtherId}>{isBuyerView ? sellerEscrowId : buyerEscrowId}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Account Details */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Account Details</Text>
        <View style={styles.detailGrid}>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Email</Text>
            <View style={styles.detailValueRow}>
              <Text style={styles.detailValue}>{user?.email || '-'}</Text>
              {user?.emailVerified === false && (
                <TouchableOpacity onPress={() => setShowVerifyEmailModal(true)}>
                  <Text style={styles.verifyLink}>Verify</Text>
                </TouchableOpacity>
              )}
              {user?.emailVerified === true && <Icons.CheckCircle size={14} color={Colors.success} />}
            </View>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Phone</Text>
            <Text style={styles.detailValue}>{user?.phone || 'Not provided'}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Username</Text>
            <Text style={styles.detailValue}>@{user?.username || 'Not set'}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Trust Score</Text>
            <View style={[styles.tierBadge, {backgroundColor: bandColorValue + '20', borderColor: bandColorValue}]}>
              <Text style={[styles.tierBadgeText, {color: bandColorValue}]}>{trustBand}</Text>
            </View>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>KYC Status</Text>
            <Text style={[styles.detailValue, {color: isVerified ? Colors.success : Colors.warning}]}>{kycStatusText}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Member Since</Text>
            <Text style={styles.detailValue}>
              {user?.createdAt ? new Date(user.createdAt).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'}) : '-'}
            </Text>
          </View>
        </View>
      </View>

      {/* Bank Account */}
      {kycStatus?.bankName && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Payout Bank Account</Text>
          <View style={styles.detailGrid}>
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Bank</Text>
              <Text style={styles.detailValue}>{kycStatus.bankName}</Text>
            </View>
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Account</Text>
              <Text style={styles.detailValue}>****{kycStatus.bankAccountNumber?.slice(-4) || '-'}</Text>
            </View>
            {kycStatus.bankAccountName && (
              <View style={styles.detailItem}>
                <Text style={styles.detailLabel}>Account Name</Text>
                <Text style={styles.detailValue}>{kycStatus.bankAccountName}</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionSection}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setShowPwdModal(true)}>
          <Icons.Lock size={18} color={Colors.dark.text} />
          <Text style={styles.actionBtnText}>Change Password</Text>
          <Icons.ChevronRight size={16} color={Colors.dark.textMuted} />
        </TouchableOpacity>

        {user?.emailVerified === false && (
          <TouchableOpacity style={styles.actionBtn} onPress={() => setShowVerifyEmailModal(true)}>
            <Icons.Mail size={18} color={Colors.dark.text} />
            <Text style={styles.actionBtnText}>Verify Email</Text>
            <Icons.ChevronRight size={16} color={Colors.dark.textMuted} />
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.actionBtn} onPress={() => {
          Alert.alert('Step-Up Auth', 'Initiate step-up authentication to verify your identity.', [
            {text: 'Cancel', style: 'cancel'},
            {text: 'Initiate', onPress: handleStepUpInitiate},
          ]);
        }}>
          <Icons.Shield size={18} color={Colors.dark.text} />
          <Text style={styles.actionBtnText}>Step-Up Authentication</Text>
          <Icons.ChevronRight size={16} color={Colors.dark.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={handleLogoutAll}>
          <Icons.Logout size={18} color={Colors.danger} />
          <Text style={[styles.actionBtnText, {color: Colors.danger}]}>Logout All Devices</Text>
          <Icons.ChevronRight size={16} color={Colors.danger} />
        </TouchableOpacity>
      </View>

      {/* Security Info */}
      <View style={styles.securityBanner}>
        <Icons.Shield size={16} color={Colors.dark.textMuted} />
        <Text style={styles.securityText}>
          Your account is protected with 256-bit encryption and secure escrow protocols.
        </Text>
      </View>

      {/* Change Password Modal */}
      <Modal visible={showPwdModal} transparent animationType="fade" onRequestClose={() => setShowPwdModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowPwdModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Lock size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Change Password</Text>
            </View>
            <Text style={styles.modalDesc}>Password must contain: at least 8 characters, 1 uppercase, 1 lowercase, 1 digit, and 1 special character.</Text>
            <TextInput style={styles.input} value={currPwd} onChangeText={setCurrPwd} placeholder="Current password" placeholderTextColor={Colors.dark.textMuted} secureTextEntry />
            <TextInput style={[styles.input, {marginTop: Spacing.md}]} value={newPwd} onChangeText={setNewPwd} placeholder="New password (min 8 chars)" placeholderTextColor={Colors.dark.textMuted} secureTextEntry />
            <TextInput style={[styles.input, {marginTop: Spacing.md}]} value={confirmPwd} onChangeText={setConfirmPwd} placeholder="Confirm new password" placeholderTextColor={Colors.dark.textMuted} secureTextEntry />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowPwdModal(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.modalDoneBtn, pwdLoading && {opacity: 0.5}]} onPress={handleChangePassword} disabled={pwdLoading}>
                {pwdLoading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.modalDoneText}>Change Password</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Step-Up Auth Modal */}
      <Modal visible={showStepUpModal} transparent animationType="fade" onRequestClose={() => { setShowStepUpModal(false); setStepUpPhase('initiate'); setStepUpOtp(''); }}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => {}}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Shield size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Step-Up Authentication</Text>
            </View>
            {stepUpPhase === 'initiate' ? (
              <>
                <Text style={styles.modalDesc}>Initiate step-up auth to verify your identity before rotating Escrow ID. An OTP will be sent to your email and phone.</Text>
                <TouchableOpacity style={[styles.modalDoneBtn, stepUpLoading && {opacity: 0.5}]} onPress={handleStepUpInitiate} disabled={stepUpLoading}>
                  {stepUpLoading ? <ActivityIndicator color="#000" size="small" /> : <><Icons.Send size={16} color="#000" /><Text style={styles.modalDoneText}>Send OTP</Text></>}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalDesc}>Enter the 6-digit verification code sent to {stepUpSentTo}</Text>
                <TextInput style={styles.input} value={stepUpOtp} onChangeText={setStepUpOtp} placeholder="000000" placeholderTextColor={Colors.dark.textMuted} keyboardType="number-pad" maxLength={6} />
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => { setShowStepUpModal(false); setStepUpPhase('initiate'); setStepUpOtp(''); }}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.modalDoneBtn, stepUpLoading && {opacity: 0.5}]} onPress={handleStepUpVerify} disabled={stepUpLoading}>
                    {stepUpLoading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.modalDoneText}>Verify Code</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Verify Email Modal */}
      <Modal visible={showVerifyEmailModal} transparent animationType="fade" onRequestClose={() => setShowVerifyEmailModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowVerifyEmailModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Mail size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Verify Email</Text>
            </View>
            <Text style={styles.modalDesc}>Enter the OTP sent to {user?.email}</Text>
            <TextInput style={styles.input} value={verifyOtp} onChangeText={setVerifyOtp} placeholder="000000" placeholderTextColor={Colors.dark.textMuted} keyboardType="number-pad" maxLength={6} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowVerifyEmailModal(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.modalDoneBtn, verifyLoading && {opacity: 0.5}]} onPress={handleVerifyEmail} disabled={verifyLoading}>
                {verifyLoading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.modalDoneText}>Verify</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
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
  refreshBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},

  // Profile header
  profileHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginBottom: Spacing.xl},
  avatar: {width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: '#000', fontWeight: '800', fontSize: 26},
  profileInfo: {flex: 1},
  profileName: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.dark.text},
  profileUsername: {fontSize: FontSize.md, color: Colors.dark.textMuted, marginTop: 2},
  roleBadge: {flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4},
  roleBadgeText: {fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5},

  // KYC status card
  statusCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.sm},
  statusCardVerified: {borderColor: Colors.successLight},
  statusCardRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  statusIcon: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center'},
  statusCardInfo: {flex: 1},
  statusCardTitle: {fontSize: FontSize.sm, color: Colors.dark.textMuted},
  statusCardValue: {fontSize: FontSize.lg, fontWeight: '700'},

  // Trust score
  trustCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.lg},
  trustRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.lg},
  trustCircle: {width: 52, height: 52, borderRadius: 26, borderWidth: 3,
    justifyContent: 'center', alignItems: 'center'},
  trustScoreValue: {fontSize: 18, fontWeight: '800'},
  trustInfo: {flex: 1},
  trustLabel: {fontSize: FontSize.xs, color: Colors.dark.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  trustBand: {fontSize: FontSize['2xl'], fontWeight: '700'},
  trustSub: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginTop: 2},

  // Escrow
  sectionCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text,
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  escrowBox: {padding: Spacing.lg},
  escrowRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  escrowInfo: {},
  escrowLabel: {fontSize: 11, fontWeight: '600', color: Colors.dark.textMuted},
  escrowIdText: {fontSize: FontSize.xl, fontWeight: '700', fontFamily: 'monospace',
    letterSpacing: 2, color: Colors.dark.text, marginTop: 4},
  escrowActions: {flexDirection: 'row', gap: Spacing.sm},
  escrowActionBtn: {flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.dark.bg, borderRadius: Radius.md, paddingVertical: 6, paddingHorizontal: Spacing.md,
    borderWidth: 1, borderColor: Colors.dark.border},
  escrowActionText: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '600'},
  rotateBtn: {borderColor: Colors.warningLight},
  escrowEmpty: {alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg},
  escrowEmptyText: {fontSize: FontSize.md, color: Colors.dark.textMuted, fontWeight: '600'},
  escrowEmptySub: {fontSize: FontSize.xs, color: Colors.dark.textMuted, textAlign: 'center'},
  escrowHint: {fontSize: 11, color: Colors.dark.textMuted, marginTop: Spacing.md, lineHeight: 16},
  escrowOtherRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.dark.border},
  escrowOtherLabel: {fontSize: 11, color: Colors.dark.textMuted, fontWeight: '500'},
  escrowOtherId: {fontSize: FontSize.sm, fontFamily: 'monospace', letterSpacing: 1, color: Colors.dark.textMuted},

  // Details grid
  detailGrid: {padding: Spacing.lg},
  detailItem: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  detailLabel: {fontSize: FontSize.sm, color: Colors.dark.textMuted},
  detailValue: {fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500', textAlign: 'right'},
  detailValueRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  verifyLink: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '600'},
  tierBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1},
  tierBadgeText: {fontSize: 10, fontWeight: '700'},

  // Actions
  actionSection: {gap: Spacing.sm, marginBottom: Spacing.lg},
  actionBtn: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.dark.surface,
    borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.dark.border,
    padding: Spacing.lg, gap: Spacing.md},
  actionBtnText: {flex: 1, fontSize: FontSize.md, color: Colors.dark.text, fontWeight: '500'},

  // Security
  securityBanner: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: 40},
  securityText: {flex: 1, fontSize: FontSize.xs, color: Colors.dark.textSecondary, lineHeight: 18},

  // Modal
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center',
    alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: Colors.dark.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.dark.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text, flex: 1},
  modalDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  input: {backgroundColor: Colors.dark.bg, borderWidth: 1.5, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: Colors.dark.surfaceHover, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center'},
  modalCancelText: {color: Colors.dark.textMuted, fontWeight: '600'},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6},
  modalDoneText: {color: '#000', fontWeight: '700'},
});
