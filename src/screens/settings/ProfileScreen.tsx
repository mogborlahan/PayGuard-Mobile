import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {trustScoreApi} from '../../api/trustScore';
import {kycApi} from '../../api/kyc';
import {TrustScoreSelfViewResponse} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

export default function ProfileScreen({navigation}: any) {
  const {user} = useAuth();
  const [trustData, setTrustData] = useState<TrustScoreSelfViewResponse | null>(null);
  const [kycStatus, setKycStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const [t, k] = await Promise.all([
          trustScoreApi.getMyTrustScore(),
          kycApi.getStatus().catch(() => null),
        ]);
        if (mountedRef.current) {
          setTrustData(t);
          setKycStatus(k);
        }
      } catch {}
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, []);

  const trustBand = trustData?.standingTier || 'N/A';
  const bandColor = trustBand === 'Excellent' ? '#d4af37' :
    trustBand === 'Strong' ? '#22c55e' :
    trustBand === 'Good' ? '#34d399' :
    trustBand === 'Fair' ? '#fbbf24' : '#f87171';
  const kycStatusText = kycStatus?.kycStatus || user?.kycStatus || 'Not Submitted';
  const isVerified = kycStatusText === 'Verified';
  const escrowId = kycStatus?.escrowId || user?.userId?.substring(0, 12) || '-';

  const fields = [
    {label: 'First Name', value: user?.firstName || '-'},
    {label: 'Last Name', value: user?.lastName || '-'},
    {label: 'Email', value: user?.email || '-'},
    {label: 'Phone', value: user?.phone || 'Not provided'},
    {label: 'Escrow ID', value: escrowId, mono: true},
    {label: 'Trust Band', value: `${trustBand} (${trustData?.standingLabel || 'N/A'})`},
    {label: 'Completed Txns', value: String(trustData?.totalCompletedTransactions || 0)},
    {label: 'Roles', value: user?.roles?.join(', ') || 'User'},
  ];

  if (loading) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>← Back</Text></TouchableOpacity>
        <ActivityIndicator color={Colors.accent} style={{marginTop: 40}} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>← Back</Text></TouchableOpacity>

      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.firstName?.[0]}{user?.lastName?.[0]}
          </Text>
        </View>
        <View style={styles.profileHeaderInfo}>
          <Text style={styles.name}>{user?.firstName} {user?.lastName}</Text>
          <Text style={styles.email}>{user?.email}</Text>
          <Text style={styles.phone}>{user?.phone || 'Phone not provided'}</Text>
        </View>
      </View>

      {/* KYC Status Card */}
      <TouchableOpacity
        style={[styles.kycCard, isVerified && styles.kycCardVerified]}
        onPress={() => navigation.navigate('More', {screen: 'Kyc'})}>
        <View style={styles.kycCardRow}>
          <View style={[styles.kycBadge, {backgroundColor: isVerified ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)'}]}>
            <Text style={[styles.kycBadgeText, {color: isVerified ? '#22c55e' : '#f59e0b'}]}>
              {isVerified ? '✓' : '!'}
            </Text>
          </View>
          <View style={{flex: 1}}>
            <Text style={styles.kycCardTitle}>KYC Status</Text>
            <Text style={[styles.kycCardStatus, {color: isVerified ? '#22c55e' : '#f59e0b'}]}>
              {kycStatusText}
            </Text>
          </View>
          <Text style={styles.arrow}>→</Text>
        </View>
      </TouchableOpacity>

      {/* Trust Score Card */}
      <View style={styles.trustScoreCard}>
        <View style={styles.trustScoreRow}>
          <View style={[styles.trustScoreCircle, {borderColor: bandColor}]}>
            <Text style={[styles.trustScoreText, {color: bandColor}]}>
              {trustData?.totalCompletedTransactions || 0}
            </Text>
          </View>
          <View style={{flex: 1}}>
            <Text style={styles.trustScoreLabel}>Standing</Text>
            <Text style={[styles.trustScoreValue, {color: bandColor}]}>{trustBand}</Text>
            <Text style={styles.trustScoreSub}>
              {trustData?.experienceLabel || 'N/A'} · {trustData?.trend || 'Stable'}
            </Text>
          </View>
        </View>
      </View>

      {/* Escrow ID Banner */}
      <View style={styles.escrowBanner}>
        <Text style={styles.escrowLabel}>Your Escrow ID (Share this with buyers)</Text>
        <Text style={styles.escrowId}>{escrowId}</Text>
      </View>

      {/* Account Details */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Account Details</Text>
        {fields.map((f, i) => (
          <View key={i} style={[styles.row, i < fields.length - 1 && styles.rowBorder]}>
            <Text style={styles.label}>{f.label}</Text>
            <Text style={[styles.value, (f as any).mono && styles.mono]}>{f.value}</Text>
          </View>
        ))}
      </View>

      {/* Seller Info */}
      {kycStatus?.bankName && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Payout Bank Account</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Bank</Text>
            <Text style={styles.value}>{kycStatus.bankName}</Text>
          </View>
          <View style={[styles.row, styles.rowBorder]}>
            <Text style={styles.label}>Account</Text>
            <Text style={styles.value}>****{kycStatus.bankAccountNumber?.slice(-4) || '-'}</Text>
          </View>
          {kycStatus.bankAccountName && (
            <View style={styles.row}>
              <Text style={styles.label}>Account Name</Text>
              <Text style={styles.value}>{kycStatus.bankAccountName}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.trustCard}>
        <Text style={styles.trustTitle}>🔒 Security</Text>
        <Text style={styles.trustText}>Your account is protected with 256-bit encryption and secure escrow protocols.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  profileHeader: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing['3xl'], gap: Spacing.lg},
  avatar: {width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: '#000', fontWeight: '700', fontSize: 26},
  profileHeaderInfo: {flex: 1},
  name: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.light.text, marginBottom: 2},
  email: {fontSize: FontSize.md, color: Colors.light.textSecondary, marginBottom: 2},
  phone: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  // KYC Card
  kycCard: {backgroundColor: '#0f1525', borderWidth: 1, borderColor: '#1e2a45',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  kycCardVerified: {borderColor: 'rgba(34,197,94,0.3)'},
  kycCardRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  kycBadge: {width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center'},
  kycBadgeText: {fontSize: 18, fontWeight: '700'},
  kycCardTitle: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
  kycCardStatus: {fontSize: FontSize.lg, fontWeight: '700'},
  arrow: {fontSize: 20, color: Colors.light.textMuted},
  // Trust Score
  trustScoreCard: {backgroundColor: '#0f1525', borderWidth: 1, borderColor: '#1e2a45',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  trustScoreRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.lg},
  trustScoreCircle: {width: 52, height: 52, borderRadius: 26, borderWidth: 3,
    justifyContent: 'center', alignItems: 'center'},
  trustScoreText: {fontSize: 18, fontWeight: '800'},
  trustScoreLabel: {fontSize: FontSize.xs, color: Colors.light.textMuted, textTransform: 'uppercase'},
  trustScoreValue: {fontSize: FontSize['2xl'], fontWeight: '700'},
  trustScoreSub: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginTop: 2},
  // Escrow ID
  escrowBanner: {backgroundColor: Colors.accentLight, borderWidth: 1, borderColor: 'rgba(129,140,248,0.2)',
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, alignItems: 'center'},
  escrowLabel: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginBottom: Spacing.sm},
  escrowId: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.accent, letterSpacing: 1},
  // Details Card
  card: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text,
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  row: {flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md},
  rowBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  label: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  value: {fontSize: FontSize.sm, color: Colors.light.text, fontWeight: '500'},
  mono: {fontFamily: 'monospace', fontSize: FontSize.sm},
  trustCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg},
  trustTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.sm},
  trustText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 20},
});
