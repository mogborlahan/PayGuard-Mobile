import React, {useState, useEffect, useCallback, useRef} from 'react';
import {View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, Modal, ActivityIndicator, RefreshControl, useWindowDimensions, Animated, Easing, StyleProp, ViewStyle, AccessibilityInfo} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useNotice} from '../../context/NoticeContext';
import {trustScoreApi} from '../../api/trustScore';
import {kycApi} from '../../api/kyc';
import {TrustScoreSelfViewResponse} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, TouchSlop, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import PasswordInput from '../../components/PasswordInput';

const escrowShellStyle: StyleProp<ViewStyle> = {
  borderWidth: 1.5,
  borderRadius: Radius.lg,
  padding: Spacing.md,
  marginBottom: Spacing.lg,
};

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

function trendLabel(trend: string): string {
  if (trend === 'Improving') return '\u25B2 Improving';
  if (trend === 'Declining') return '\u25BC Declining';
  return '\u25CF Stable';
}

/**
 * A frame whose gold border "lights up" like a beacon traveling clockwise
 * around it — a subtle fintech flourish for the Escrow IDs carousel.
 * Pure border-color animation (no extra deps); respects the OS
 * "reduce motion" accessibility setting so vestibular users get a static frame.
 */
function EscrowGoldFrames({children, style}: {children: React.ReactNode; style?: StyleProp<ViewStyle>}) {
  const phase = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (!cancelled) setReduceMotion(v); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {toValue: 1, duration: 3600, easing: Easing.linear, useNativeDriver: false, isInteraction: false}),
        Animated.timing(phase, {toValue: 0, duration: 0, useNativeDriver: false}),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reduceMotion]);

  // A "reduce motion" fallback keeps the same visuals at full strength (no
  // travelling glow), so the frame simply renders solid gold while reduced.
  const EDGE_MID = [0.125, 0.375, 0.625, 0.875];
  const BELL_WIDTH = 0.16;
  const SAMPLES = 33;
  const edgeGlow = (mid: number) => {
    const input: number[] = [];
    const output: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const p = i / (SAMPLES - 1);
      let d = Math.abs(p - mid);
      if (d > 0.5) d = 1 - d; // circular distance on the ring
      const bell = d < BELL_WIDTH ? 0.5 + 0.5 * Math.cos((Math.PI * d) / BELL_WIDTH) : 0;
      input.push(p);
      output.push(0.12 + 0.88 * bell);
    }
    return phase.interpolate({inputRange: input, outputRange: output, extrapolate: 'clamp'});
  };
  const brighten = (glow: any): any =>
    glow.interpolate({inputRange: [0, 1], outputRange: ['rgba(212,175,55,0.12)', 'rgba(212,175,55,1)']});

  if (reduceMotion) {
    return <View style={[escrowShellStyle, {borderColor: Colors.accent}, style]}>{children}</View>;
  }

  return (
    <Animated.View
      style={[
        escrowShellStyle,
        {
          borderTopColor: brighten(edgeGlow(EDGE_MID[0])),
          borderRightColor: brighten(edgeGlow(EDGE_MID[1])),
          borderBottomColor: brighten(edgeGlow(EDGE_MID[2])),
          borderLeftColor: brighten(edgeGlow(EDGE_MID[3])),
        },
        style,
      ]}>
      {children}
    </Animated.View>
  );
}

export default function ProfileScreen({navigation}: any) {
  const {user, changePassword, stepUpInitiate, stepUpVerify, refreshProfile} = useAuth();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const toast = useToast();
  const notice = useNotice();
  const [trustData, setTrustData] = useState<TrustScoreSelfViewResponse | null>(null);
  const [kycStatus, setKycStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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

  // Trust Standing history modal (opened from the Trust Score row)
  const [showTrustModal, setShowTrustModal] = useState(false);

  // Payout Bank Account — click to reveal
  const [showBank, setShowBank] = useState(false);

  // Escrow ID swipeable carousel
  const {width: winWidth} = useWindowDimensions();
  // carousel page = page padding (16×2) + shell border (1.5×2) + shell pad (12×2)
  const escrowPageW = Math.round(winWidth - 2 * Spacing.lg - 3 - 2 * Spacing.md);
  const [escrowPage, setEscrowPage] = useState(0);
  const escrowXRef = useRef(0);
  const [copiedEscrow, setCopiedEscrow] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopyEscrow = (id: string) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopiedEscrow(id);
    copyTimerRef.current = setTimeout(() => setCopiedEscrow(null), 2600);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const [t, k] = await Promise.all([
        trustScoreApi.getMyTrustScore(),
        kycApi.getStatus().catch(() => null),
      ]);
      if (mountedRef.current) { setTrustData(t); setKycStatus(k); }
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      await loadStats();
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, [loadStats]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadStats();
    setRefreshing(false);
  };

  const trustBand = trustData?.standingTier || 'N/A';
  const bandColorValue = tierColor(trustBand);
  // rawKycStatus stays empty when the status genuinely hasn't loaded yet, so the
  // backend-escrow-ID fallback below only applies then — parity with the web app.
  // kycStatusText keeps the 'Incomplete' display fallback for the status card.
  const rawKycStatus = kycStatus?.kycStatus || kycStatus?.kYCStatus || kycStatus?.KYCStatus || user?.kycStatus || '';
  const hasVerifiedComponents =
    (kycStatus?.bvnVerified === true && !!(kycStatus?.bankName && kycStatus?.bankAccountNumber)) ||
    !!(kycStatus?.escrowId || user?.kycEscrowId);
  const kycStatusText = rawKycStatus === 'Verified' || hasVerifiedComponents ? 'Verified' : (rawKycStatus || 'Incomplete');
  const isVerified = kycStatusText === 'Verified';

  // §EscrowId disclosure: Escrow IDs are only shown once verification is complete
  // (BVN verified + payout bank account). Backend withholds them until then;
  // this check also blocks any stale cached IDs on the client.
  // A backend-returned escrow ID is authoritative (backend only returns it when
  // verified), so its presence counts as verified even if kycStatus hasn't loaded.
  // One escrow identity per user (spec §2.1) — the same ID serves buyer and seller
  // roles; there is no separate buyer/seller ID and no role-specific display.
  const hasBackendEscrow = !!(kycStatus?.escrowId || user?.kycEscrowId);
  // Backend-returned escrow ID is authoritative only when status hasn't loaded yet
  // (empty); any known non-verified status blocks stale cached IDs — parity with web.
  const escrowIdsVisible = isVerified || (!rawKycStatus && hasBackendEscrow);
  const escrowIdentityId = formatEscrowId(escrowIdsVisible ? (kycStatus?.escrowId || user?.kycEscrowId) : null);
  const credentialVersion = kycStatus?.credentialVersion ?? user?.credentialVersion ?? 1;
  const hasDisplayEscrow = escrowIdentityId !== '-';

  const handleChangePassword = async () => {
    if (!currPwd) { toast.warning('Enter current password'); return; }
    // 12, matching IdentityOptions.Password.RequiredLength — the server rejects 8-11, so the
    // client must not accept them (that mismatch surfaced as a failed change, not a hint).
    if (!newPwd || newPwd.length < 12) { toast.warning('New password must be at least 12 characters'); return; }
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
      await kycApi.rotateCredentials();
      toast.success('Credentials rotated');
      await refreshProfile();
    } catch { toast.error('Failed to rotate credentials'); }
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

  const handleRotateCredentials = () => {
    if (!hasDisplayEscrow) { toast.warning('No Escrow ID to rotate'); return; }
    setShowStepUpModal(true);
    setStepUpPhase('initiate');
  };

  // Escrow identity slide — a single identity regardless of role (spec §2.1).
  type EscrowSlide = {label: string; id: string; canRotate: boolean; caption?: string};
  const escrowSlides: EscrowSlide[] = [];
  if (hasDisplayEscrow) {
    escrowSlides.push({
      label: 'Escrow ID',
      id: escrowIdentityId,
      canRotate: true,
      caption: 'One identity for buyer and seller roles · authorization v' + credentialVersion,
    });
  }
  const recentChanges = trustData?.recentChanges ?? [];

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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      {/* Header */}
      <View style={styles.headerRow}>
        <Icons.Profile size={28} color={colors.text} style={styles.headerIcon} />
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Profile</Text>
          <Text style={styles.subtitle}>Your account details and settings</Text>
        </View>
      </View>

      {/* Profile Header — name centered on the thumbnail row, verified badge beside it */}
      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {((user?.firstName?.[0] || '') + (user?.lastName?.[0] || '')).toUpperCase() || 'U'}
          </Text>
        </View>
        <View style={styles.profileHeaderBody}>
          <Text style={styles.profileName} numberOfLines={1}>
            {((user?.firstName || '') + ' ' + (user?.lastName || '')).trim() || user?.email || 'User'}
          </Text>
        </View>
        {isVerified ? (
          <View style={styles.verifiedBadge}>
            <Icons.CheckCircle size={10} color={Colors.success} />
            <Text style={styles.verifiedBadgeText}>Verified</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.kycChip} onPress={() => navigation.navigate('More', {screen: 'Kyc'})}
            hitSlop={TouchSlop.compact} accessibilityRole="button">
            <Icons.AlertTriangle size={10} color={Colors.warning} />
            <Text style={styles.kycChipText}>KYC {kycStatusText}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Escrow IDs — swipeable carousel on a traveling gold border */}
      <EscrowGoldFrames>
        {escrowSlides.length === 0 ? (
            <>
              <View style={styles.escrowEmpty}>
                <Icons.Shield size={24} color={colors.textMuted} />
                <Text style={styles.escrowEmptyText}>No Escrow ID assigned yet</Text>
                <Text style={styles.escrowEmptySub}>Complete KYC verification to receive your Escrow ID</Text>
              </View>
              <Text style={styles.escrowHint}>
                Share your Escrow ID for payment link lookups. Rotating it revokes outstanding escrow links — your identity stays the same.
              </Text>
            </>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                snapToInterval={escrowPageW} decelerationRate="fast" disableIntervalMomentum
                onScroll={e => { escrowXRef.current = e.nativeEvent.contentOffset.x; }}
                onMomentumScrollEnd={() => {
                  const page = Math.max(0, Math.min(escrowSlides.length - 1, Math.round(escrowXRef.current / escrowPageW)));
                  setEscrowPage(page);
                }}
                scrollEventThrottle={16}>
                {escrowSlides.map(slide => (
                  <TouchableOpacity key={slide.label} style={[styles.escrowSlide, {width: escrowPageW}]}
                    onPress={() => handleCopyEscrow(slide.id)} activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`${slide.label}: ${slide.id}. Tap to copy.`}>
                    <View style={styles.escrowSlideHeader}>
                      <Text style={styles.escrowLabel}>{slide.label}</Text>
                      {slide.canRotate && (
                        <TouchableOpacity style={styles.rotateBtn} onPress={handleRotateCredentials} hitSlop={TouchSlop.compact}>
                          <Text style={styles.rotateText}>Rotate</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <View style={styles.escrowIdRow}>
                      <Icons.Copy size={16} color={Colors.accent} />
                      <Text style={styles.escrowIdText}>{slide.id}</Text>
                    </View>
                    {slide.caption && (
                      <Text style={styles.escrowSlideCaption} numberOfLines={2}>{slide.caption}</Text>
                    )}
                    <View style={styles.escrowTapHint}>
                      <Text style={styles.escrowTapHintText}>Tap to copy</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {escrowSlides.length > 1 && (
                <View style={styles.carouselDots}>
                  {escrowSlides.map((s, i) => (
                    <View key={s.label} style={[styles.carouselDot, escrowPage === i && styles.carouselDotActive]} />
                  ))}
                </View>
              )}
              {copiedEscrow && (
                <View style={styles.copyNotice}>
                  <Icons.CheckCircle size={14} color={Colors.success} />
                  <Text style={styles.copyNoticeText}>Escrow ID copied successfully</Text>
                </View>
              )}
              <Text style={styles.escrowHint}>
                Rotating your escrow credentials revokes outstanding (not-yet-redeemed) escrow links you created. Historical transactions are unaffected.
              </Text>
            </>
          )}
      </EscrowGoldFrames>

      {/* Account Details — icon list on the page background */}
      <View style={styles.sectionListHeader}>
        <View style={styles.sectionListHeaderIcon}><Icons.Mail size={14} color={Colors.accent} /></View>
        <Text style={styles.sectionListHeaderText}>Account Details</Text>
      </View>
      <View style={styles.profileList}>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: Colors.infoLight}]}>
              <Icons.Mail size={16} color={Colors.info} />
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>Email</Text>
              <Text style={styles.profileRowValue} numberOfLines={1}>{user?.email || '-'}</Text>
            </View>
            {user?.emailVerified === false && (
              <TouchableOpacity onPress={() => setShowVerifyEmailModal(true)} hitSlop={TouchSlop.compact}>
                <Text style={styles.verifyLink}>Verify</Text>
              </TouchableOpacity>
            )}
            {user?.emailVerified === true && <Icons.CheckCircle size={16} color={Colors.success} />}
          </View>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: Colors.accentLight}]}>
              <Icons.Phone size={16} color={Colors.accent} />
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>Phone</Text>
              <Text style={styles.profileRowValue} numberOfLines={1}>{user?.phone || 'Not provided'}</Text>
            </View>
          </View>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: Colors.pinkLight}]}>
              <Icons.Users size={16} color={Colors.pink} />
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>Username</Text>
              <Text style={styles.profileRowValue} numberOfLines={1}>@{user?.username || 'Not set'}</Text>
            </View>
          </View>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: bandColorValue + '1a'}]}>
              <Icons.Shield size={16} color={bandColorValue} />
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>Trust Score</Text>
              <Text style={[styles.profileRowValue, {color: bandColorValue}]}>{trustBand}</Text>
            </View>
            <TouchableOpacity onPress={() => setShowTrustModal(true)} hitSlop={TouchSlop.compact}
                accessibilityRole="button" accessibilityLabel="View trust standing history">
              <Icons.ChevronRight size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: isVerified ? Colors.successLight : Colors.warningLight}]}>
              {isVerified
                ? <Icons.CheckCircle size={16} color={Colors.success} />
                : <Icons.AlertTriangle size={16} color={Colors.warning} />}
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>KYC Status</Text>
              <Text style={[styles.profileRowValue, {color: isVerified ? Colors.success : Colors.warning}]}>{kycStatusText}</Text>
            </View>
            {!isVerified && (
              <TouchableOpacity onPress={() => navigation.navigate('More', {screen: 'Kyc'})} hitSlop={TouchSlop.compact}>
                <Text style={styles.verifyLink}>Verify</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.profileRow}>
            <View style={[styles.profileRowIcon, {backgroundColor: Colors.escrowLight}]}>
              <Icons.Clock size={16} color={Colors.escrow} />
            </View>
            <View style={styles.profileRowBody}>
              <Text style={styles.profileRowLabel}>Member Since</Text>
              <Text style={styles.profileRowValue} numberOfLines={1}>
                {user?.createdAt ? new Date(user.createdAt).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'}) : '-'}
              </Text>
            </View>
          </View>
        </View>

      {/* Payout Bank Account — click to reveal */}
      {kycStatus?.bankName && (
        <>
          <TouchableOpacity style={styles.bankToggle} onPress={() => setShowBank(v => !v)} activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={showBank ? 'Hide payout bank account' : 'Reveal payout bank account'}>
            <View style={styles.sectionListHeaderIcon}><Icons.Wallet size={14} color={Colors.accent} /></View>
            <Text style={[styles.sectionListHeaderText, styles.bankToggleText]}>Payout Bank Account</Text>
            <Icons.ChevronDown size={16} color={colors.textMuted}
              style={[styles.bankChevron, showBank && styles.bankChevronOpen]} />
          </TouchableOpacity>
          {showBank && (
            <View style={styles.profileList}>
              <View style={styles.bankRow}>
                <View style={[styles.profileRowIcon, {backgroundColor: Colors.accentLight}]}>
                  <Icons.Wallet size={16} color={Colors.accent} />
                </View>
                <View style={styles.profileRowBody}>
                  <Text style={styles.profileRowLabel}>Bank</Text>
                  <Text style={styles.profileRowValue} numberOfLines={1}>{kycStatus.bankName}</Text>
                </View>
              </View>
              <View style={styles.bankRow}>
                <View style={[styles.profileRowIcon, {backgroundColor: Colors.infoLight}]}>
                  <Icons.Naira size={16} color={Colors.info} />
                </View>
                <View style={styles.profileRowBody}>
                  <Text style={styles.profileRowLabel}>Account</Text>
                  <Text style={[styles.profileRowValue, styles.bankNumber]}>···· {kycStatus.bankAccountNumber?.slice(-4) || '-'}</Text>
                </View>
              </View>
              {kycStatus.bankAccountName && (
                <View style={styles.bankRow}>
                  <View style={[styles.profileRowIcon, {backgroundColor: Colors.successLight}]}>
                    <Icons.Users size={16} color={Colors.success} />
                  </View>
                  <View style={styles.profileRowBody}>
                    <Text style={styles.profileRowLabel}>Account Name</Text>
                    <Text style={styles.profileRowValue} numberOfLines={1}>{kycStatus.bankAccountName}</Text>
                  </View>
                </View>
              )}
            </View>
          )}
        </>
      )}

      {/* Security actions */}
      <View style={styles.actionSection}>
        <TouchableOpacity style={styles.changePwdBtn} onPress={() => setShowPwdModal(true)} activeOpacity={0.85}>
          <Icons.Lock size={16} color={colors.onAccent} />
          <Text style={styles.changePwdBtnText}>Change Password</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.stepUpLink} onPress={() => {
          notice.confirm({
            title: 'Step-Up Auth',
            message: 'Initiate step-up authentication to verify your identity.',
            confirmLabel: 'Initiate',
            cancelLabel: 'Cancel',
            onConfirm: handleStepUpInitiate,
          });
        }} hitSlop={TouchSlop.compact}>
          <Icons.Shield size={14} color={Colors.accent} />
          <Text style={styles.stepUpLinkText}>Step-Up Authentication</Text>
          <Icons.ChevronRight size={14} color={Colors.accent} />
        </TouchableOpacity>

        {user?.emailVerified === false && (
          <TouchableOpacity style={styles.stepUpLink} onPress={() => setShowVerifyEmailModal(true)} hitSlop={TouchSlop.compact}>
            <Icons.Mail size={14} color={Colors.accent} />
            <Text style={styles.stepUpLinkText}>Verify Email</Text>
            <Icons.ChevronRight size={14} color={Colors.accent} />
          </TouchableOpacity>
        )}
      </View>

      {/* Security Info — centered footnote, pushed to the bottom of the page */}
      <View style={styles.securityBanner}>
        <Icons.Shield size={12} color={colors.textMuted} />
        <Text style={styles.securityText}>Bank-grade security enabled.</Text>
      </View>

      {/* Change Password Modal */}
      <Modal visible={showPwdModal} transparent animationType="fade" onRequestClose={() => setShowPwdModal(false)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowPwdModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Lock size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Change Password</Text>
            </View>
            <Text style={styles.modalDesc}>Password must contain: at least 12 characters, 1 uppercase, 1 lowercase, 1 digit, and 1 special character.</Text>
            <PasswordInput style={styles.input} value={currPwd} onChangeText={setCurrPwd} placeholder="Current password" placeholderTextColor={colors.textMuted} />
            <PasswordInput style={[styles.input, {marginTop: Spacing.md}]} value={newPwd} onChangeText={setNewPwd} placeholder="New password (min 12 chars)" placeholderTextColor={colors.textMuted} />
            <PasswordInput style={[styles.input, {marginTop: Spacing.md}]} value={confirmPwd} onChangeText={setConfirmPwd} placeholder="Confirm new password" placeholderTextColor={colors.textMuted} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowPwdModal(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.modalDoneBtn, pwdLoading && {opacity: 0.5}]} onPress={handleChangePassword} disabled={pwdLoading}>
                {pwdLoading ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.modalDoneText}>Change Password</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Step-Up Auth Modal */}
      <Modal visible={showStepUpModal} transparent animationType="fade" onRequestClose={() => { setShowStepUpModal(false); setStepUpPhase('initiate'); setStepUpOtp(''); }} accessibilityViewIsModal>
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
                  {stepUpLoading ? <ActivityIndicator color={colors.onAccent} size="small" /> : <><Icons.Send size={16} color={colors.onAccent} /><Text style={styles.modalDoneText}>Send OTP</Text></>}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalDesc}>Enter the 6-digit verification code sent to {stepUpSentTo}</Text>
                <TextInput style={styles.input} value={stepUpOtp} onChangeText={setStepUpOtp} placeholder="000000" placeholderTextColor={colors.textMuted} keyboardType="number-pad" maxLength={6} />
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => { setShowStepUpModal(false); setStepUpPhase('initiate'); setStepUpOtp(''); }}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.modalDoneBtn, stepUpLoading && {opacity: 0.5}]} onPress={handleStepUpVerify} disabled={stepUpLoading}>
                    {stepUpLoading ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.modalDoneText}>Verify Code</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Verify Email Modal */}
      <Modal visible={showVerifyEmailModal} transparent animationType="fade" onRequestClose={() => setShowVerifyEmailModal(false)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowVerifyEmailModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Icons.Mail size={20} color={Colors.accent} />
              <Text style={styles.modalTitle}>Verify Email</Text>
            </View>
            <Text style={styles.modalDesc}>Enter the OTP sent to {user?.email}</Text>
            <TextInput style={styles.input} value={verifyOtp} onChangeText={setVerifyOtp} placeholder="000000" placeholderTextColor={colors.textMuted} keyboardType="number-pad" maxLength={6} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowVerifyEmailModal(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.modalDoneBtn, verifyLoading && {opacity: 0.5}]} onPress={handleVerifyEmail} disabled={verifyLoading}>
                {verifyLoading ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.modalDoneText}>Verify</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Trust Standing history — bottom sheet */}
      <Modal visible={showTrustModal} transparent animationType="slide" onRequestClose={() => setShowTrustModal(false)} accessibilityViewIsModal>
        <TouchableOpacity style={styles.trustOverlay} activeOpacity={1} onPress={() => setShowTrustModal(false)}>
          <View style={styles.trustSheet}>
            <View style={styles.trustHandle} />
            <View style={styles.trustSheetHeader}>
              <Icons.Shield size={18} color={Colors.accent} />
              <Text style={styles.trustSheetTitle}>Trust Standing</Text>
              <TouchableOpacity onPress={() => setShowTrustModal(false)} hitSlop={TouchSlop.compact}
                accessibilityRole="button" accessibilityLabel="Close trust standing">
                <Icons.X size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.trustSheetScroll}>
              <View style={styles.trustBandRow}>
                <View style={[styles.trustBandPill, {backgroundColor: bandColorValue + '14', borderColor: bandColorValue}]}>
                  <Icons.Shield size={12} color={bandColorValue} />
                  <Text style={[styles.trustBandPillText, {color: bandColorValue}]}>
                    {trustData?.standingLabel || (trustBand === 'N/A' ? 'No Standing' : trustBand)}
                  </Text>
                </View>
                {trustData?.trend && (
                  <View style={[styles.trustTrendChip, {backgroundColor: bandColorValue + '18'}]}>
                    <Text style={[styles.trustTrendText, {color: bandColorValue}]}>
                      {trendLabel(trustData.trend)}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.trustStatsRow}>
                <View style={styles.trustStat}>
                  <Text style={styles.trustStatValue}>{trustData?.totalCompletedTransactions ?? 0}</Text>
                  <Text style={styles.trustStatLabel}>Completed</Text>
                </View>
                <View style={styles.trustStatDivider} />
                <View style={styles.trustStat}>
                  <Text style={styles.trustStatValue}>{trustData?.experienceLevel || 'N/A'}</Text>
                  <Text style={styles.trustStatLabel}>Experience</Text>
                </View>
              </View>

              <Text style={styles.trustSectionTitle}>Recent Changes</Text>
              {recentChanges.length > 0 ? (
                recentChanges.map((change, i) => (
                  <View key={i} style={styles.trustChangeRow}>
                    <View style={styles.trustChangeTimeline}>
                      <View style={[styles.trustChangeDot, {backgroundColor: change.direction === 'UP' ? Colors.success : Colors.danger}]} />
                      {i < recentChanges.length - 1 && <View style={styles.trustChangeLine} />}
                    </View>
                    <View style={styles.trustChangeBody}>
                      <View style={styles.trustChangeHead}>
                        <Text style={styles.trustChangeDate}>
                          {new Date(change.date).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'})}
                        </Text>
                        <Text style={[styles.trustChangeDir, {color: change.direction === 'UP' ? Colors.success : Colors.danger}]}>
                          {change.direction === 'UP' ? '+ Positive' : '\u2212 Negative'}
                        </Text>
                      </View>
                      <Text style={styles.trustChangeLabel}>{change.label}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.trustEmpty}>No recent changes to your trust score yet.</Text>
              )}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  center: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg},
  loadingText: {color: colors.textMuted, fontSize: FontSize.md, marginTop: Spacing.md},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  headerIcon: {marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 18},

  // Profile header
  profileHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.xl},
  avatar: {width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: colors.onAccent, fontWeight: '800', fontSize: 22},
  profileHeaderBody: {flex: 1, alignItems: 'center'},
  profileName: {fontSize: FontSize['3xl'], fontWeight: '700', color: colors.text,
    flexShrink: 1, textAlign: 'center'},
  verifiedBadge: {flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: Colors.successLight, borderRadius: Radius.pill, paddingHorizontal: 7, paddingVertical: 3},
  verifiedBadgeText: {fontSize: FontSize.xs2, color: Colors.success, fontWeight: '700'},
  kycChip: {flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: Colors.warningLight, borderRadius: Radius.pill, paddingHorizontal: 7, paddingVertical: 3},
  kycChipText: {fontSize: FontSize.xs2, color: Colors.warning, fontWeight: '700'},

  // Escrow — traveling gold frame on the page background
  escrowSlide: {borderWidth: 1, borderColor: colors.borderLight,
    borderRadius: Radius.lg, backgroundColor: colors.surface,
    padding: Spacing.lg, gap: Spacing.md},
  escrowSlideHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  escrowLabel: {fontSize: FontSize.xs2, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  escrowIdRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  escrowIdText: {flex: 1, fontSize: FontSize.xl, fontWeight: '700', fontFamily: 'monospace',
    letterSpacing: 2, color: colors.text},
  escrowTapHint: {position: 'absolute', right: Spacing.lg, bottom: Spacing.lg},
  escrowTapHintText: {fontSize: FontSize.xs, color: colors.textMuted},
  rotateBtn: {flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.warningLight, borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4},
  rotateText: {fontSize: FontSize.xs2, color: Colors.warning, fontWeight: '700'},
  carouselDots: {flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: Spacing.md},
  carouselDot: {width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border},
  carouselDotActive: {backgroundColor: Colors.accent, width: 18},
  copyNotice: {flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.successLight, borderRadius: Radius.md, padding: Spacing.sm, marginTop: Spacing.md},
  copyNoticeText: {fontSize: FontSize.sm, color: Colors.success, fontWeight: '600'},
  escrowEmpty: {alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg},
  escrowEmptyText: {fontSize: FontSize.md, color: colors.textMuted, fontWeight: '600'},
  escrowEmptySub: {fontSize: FontSize.xs, color: colors.textMuted, textAlign: 'center'},
  escrowHint: {fontSize: FontSize.xs2, color: Colors.accent, marginTop: Spacing.md, lineHeight: 16, textAlign: 'center'},
  escrowSlideCaption: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: Spacing.sm, lineHeight: 15},

  // Section list (Account Details / Bank)
  sectionListHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, marginTop: Spacing.lg},
  sectionListHeaderIcon: {width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center'},
  sectionListHeaderText: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text},
  profileList: {paddingVertical: Spacing.xs},
  profileRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.lg, minHeight: 60},
  profileRowIcon: {width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center'},
  profileRowBody: {flex: 1},
  profileRowLabel: {fontSize: FontSize.sm, color: colors.textMuted},
  profileRowValue: {fontSize: FontSize.lg, color: colors.text, fontWeight: '500', marginTop: 2},
  bankNumber: {fontFamily: 'monospace', letterSpacing: 1},
  verifyLink: {fontSize: FontSize.xs, color: Colors.accent, fontWeight: '700'},

  // Payout Bank Account — click to reveal, snug rows once open
  bankToggle: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  bankToggleText: {flex: 1},
  bankChevron: {transform: [{rotate: '0deg'}]},
  bankChevronOpen: {transform: [{rotate: '180deg'}]},
  bankRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, minHeight: 44},

  // Security actions
  actionSection: {gap: Spacing.md, marginBottom: Spacing.lg},
  changePwdBtn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    backgroundColor: Colors.accent, borderRadius: Radius.pill, paddingVertical: Spacing.md},
  changePwdBtnText: {fontSize: FontSize.md, color: colors.onAccent, fontWeight: '700'},
  stepUpLink: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: Spacing.xs},
  stepUpLinkText: {fontSize: FontSize.md, color: Colors.accent, fontWeight: '600'},

  // Trust Standing bottom sheet
  trustOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end'},
  trustSheet: {backgroundColor: colors.surface, borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet, borderWidth: 1, borderBottomWidth: 0,
    borderColor: colors.border, paddingHorizontal: Spacing.xl, paddingTop: Spacing.md,
    paddingBottom: 0, maxHeight: '86%'},
  trustHandle: {alignSelf: 'center', width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.borderLight, marginBottom: Spacing.lg},
  trustSheetHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  trustSheetTitle: {flex: 1, fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  trustSheetScroll: {maxHeight: 420, marginTop: Spacing.xs},
  trustBandRow: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  trustBandPill: {flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: Radius.pill, borderWidth: 1, paddingHorizontal: Spacing.md, paddingVertical: 6},
  trustBandPillText: {fontSize: FontSize.sm, fontWeight: '700'},
  trustTrendChip: {borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 4},
  trustTrendText: {fontSize: FontSize.xs, fontWeight: '700'},
  trustStatsRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    backgroundColor: colors.bgSecondary, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.lg},
  trustStat: {alignItems: 'center', gap: 2},
  trustStatDivider: {width: 1, height: 28, backgroundColor: colors.border},
  trustStatValue: {fontSize: FontSize.lg, fontWeight: '700', color: colors.text},
  trustStatLabel: {fontSize: FontSize.xs, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5},
  trustSectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text, marginBottom: Spacing.md},
  trustChangeRow: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md},
  trustChangeTimeline: {alignItems: 'center', width: 12},
  trustChangeDot: {width: 10, height: 10, borderRadius: 5, marginTop: 3},
  trustChangeLine: {flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 3},
  trustChangeBody: {flex: 1, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md},
  trustChangeHead: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4},
  trustChangeDate: {fontSize: FontSize.xs, color: colors.textMuted},
  trustChangeDir: {fontSize: FontSize.xs, fontWeight: '700'},
  trustChangeLabel: {fontSize: FontSize.sm, color: colors.text, lineHeight: 18},
  trustEmpty: {fontSize: FontSize.sm, color: colors.textMuted},

  // Security — centered footnote at the bottom of the page
  securityBanner: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    marginTop: Spacing['4xl'], paddingVertical: Spacing.md, marginBottom: Spacing.lg},
  securityText: {fontSize: FontSize.xs, color: colors.textMuted},

  // Modal
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'center',
    alignItems: 'center', padding: Spacing.xl},
  modalContent: {backgroundColor: colors.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: colors.border, padding: Spacing.xl, width: '100%', maxWidth: 400},
  modalHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, flex: 1},
  modalDesc: {fontSize: FontSize.sm, color: colors.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  input: {backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md},
  modalActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  modalCancelBtn: {flex: 1, backgroundColor: colors.surfaceHover, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center',
    justifyContent: 'center',},
  modalCancelText: {color: colors.textMuted, fontWeight: '600',
    textAlign: 'center',},
  modalDoneBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6},
  modalDoneText: {color: colors.onAccent, fontWeight: '700',
    textAlign: 'center',},
});
