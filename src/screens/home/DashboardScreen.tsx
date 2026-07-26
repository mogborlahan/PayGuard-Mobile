import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {escrowApi} from '../../api/escrow';
import {walletApi} from '../../api/wallet';
import {trustScoreApi} from '../../api/trustScore';
import {TransactionResult, WalletResult, TrustScoreBadgeResponse} from '../../types';
import {Colors, Spacing, FontSize, Radius, Shadow} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function DashboardScreen({navigation}: any) {
  const {user, logout} = useAuth();
  const [wallet, setWallet] = useState<WalletResult | null>(null);
  const [recentTxns, setRecentTxns] = useState<TransactionResult[]>([]);
  const [trustBadge, setTrustBadge] = useState<TrustScoreBadgeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const [w, txns, badge] = await Promise.all([
        walletApi.getBalance(),
        escrowApi.list(),
        trustScoreApi.getMyTrustScore().then(
          d => ({
            experienceLevel: d.experienceLevel,
            standingTier: d.standingTier,
            verified: d.factors.some(f => f.type === 'KYC' && f.direction === 'POSITIVE'),
            completedTransactions: d.totalCompletedTransactions,
          }),
          () => null,
        ),
      ]);
      if (mountedRef.current) {
        setWallet(w);
        setTrustBadge(badge);
        setRecentTxns(txns.sort((a: any, b: any) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 5));
      }
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        await loadData();
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  if (loading) return <SkeletonLoader />;

  const activeTxns = recentTxns.filter(t =>
    ['Funded', 'InProgress', 'Delivered'].includes(t.status));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
        tintColor={Colors.accent} />}>
      {/* KYC Status Banner - Hidden when KYC is complete */}
      {(user?.kycStatus === 'NotSubmitted' || user?.kycStatus === 'Not Submitted' || !user?.kycStatus) && (
        <TouchableOpacity style={styles.kycBanner} onPress={() => navigation.navigate('More', {screen: 'Kyc'})}>
          <Text style={styles.kycBannerIcon}>⚠️</Text>
          <View style={{flex: 1}}>
            <Text style={styles.kycBannerTitle}>KYC Verification Required</Text>
            <Text style={styles.kycBannerText}>Complete your identity verification to unlock all features</Text>
          </View>
          <Text style={styles.kycBannerArrow}>→</Text>
        </TouchableOpacity>
      )}

      {/* Greeting */}
      <View style={styles.greeting}>
        <Text style={styles.greetingSub}>Welcome back</Text>
        <Text style={styles.greetingName}>{user?.firstName || 'User'}</Text>
      </View>

      {/* Trust Badge — clickable card linking to full Trust Profile */}
      {trustBadge && (
        <TouchableOpacity
          style={styles.trustBadge}
          onPress={() => navigation.navigate('More', {screen: 'TrustScore'})}
          activeOpacity={0.7}>
          <View style={styles.trustBadgeRow}>
            <View style={styles.trustBadgeAvatars}>
              <View style={[styles.trustBadgeCircle, {backgroundColor: '#60a5fa'}]}>
                <Text style={styles.trustBadgeCircleText}>
                  {trustBadge.experienceLevel[0]}
                </Text>
              </View>
              <View
                style={[
                  styles.trustBadgeCircle,
                  styles.trustBadgeCircleRight,
                  {
                    backgroundColor:
                      trustBadge.standingTier === 'Excellent'
                        ? '#d4af37'
                        : trustBadge.standingTier === 'Strong'
                          ? '#22c55e'
                          : trustBadge.standingTier === 'Good'
                            ? '#34d399'
                            : trustBadge.standingTier === 'Fair'
                              ? '#fbbf24'
                              : '#f87171',
                  },
                ]}>
                <Text style={styles.trustBadgeCircleText}>
                  {trustBadge.standingTier[0]}
                </Text>
              </View>
            </View>
            <View style={styles.trustBadgeInfo}>
              <Text style={styles.trustBadgeTitle}>Trust Profile</Text>
              <Text style={styles.trustBadgeSub}>
                {trustBadge.experienceLevel} · {trustBadge.standingTier} Standing
                {trustBadge.completedTransactions > 0 &&
                  ` · ${trustBadge.completedTransactions} txns`}
              </Text>
            </View>
            <Text style={styles.trustBadgeArrow}>→</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Wallet Card */}
      {wallet && (
        <View style={styles.walletCard}>
          <Text style={styles.walletLabel}>Available Balance</Text>
          <Text style={styles.walletBalance}>
            {wallet.balance.toLocaleString(undefined, {minimumFractionDigits: 2})}
            <Text style={styles.walletCurrency}> {wallet.currency}</Text>
          </Text>
          <Text style={styles.walletStatus}>{wallet.status}</Text>
        </View>
      )}

      {/* Balance Breakdown */}
      {wallet && (
        <View style={styles.breakdown}>
          <View style={styles.breakItem}>
            <Text style={styles.breakLabel}>Available</Text>
            <Text style={styles.breakValue}>{wallet.balance.toFixed(2)}</Text>
          </View>
          <View style={styles.breakItem}>
            <Text style={styles.breakLabel}>Locked</Text>
            <Text style={[styles.breakValue, {color: Colors.escrow}]}>
              {wallet.lockedBalance?.toFixed(2) || '0.00'}
            </Text>
          </View>
          <View style={styles.breakItem}>
            <Text style={styles.breakLabel}>Pending</Text>
            <Text style={[styles.breakValue, {color: Colors.warning}]}>
              {wallet.pendingBalance?.toFixed(2) || '0.00'}
            </Text>
          </View>
          <View style={styles.breakItem}>
            <Text style={styles.breakLabel}>Withdrawable</Text>
            <Text style={[styles.breakValue, {color: Colors.success}]}>
              {wallet.balance.toFixed(2)}
            </Text>
          </View>
        </View>
      )}

      {/* Quick Actions */}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => navigation.navigate('Transactions')}>
          <Text style={styles.actionBtnText}>+ New Escrow</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtnSecondary}
          onPress={() => navigation.navigate('More', {screen: 'CreatePaymentLink'})}>
          <Text style={styles.actionBtnSecondaryText}>Create Link</Text>
        </TouchableOpacity>
      </View>

      {/* Overview Stats */}
      <Text style={styles.sectionTitle}>Overview</Text>
      <View style={styles.statGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Money in Escrow</Text>
          <Text style={styles.statValue}>
            {activeTxns.reduce((s, t) => s + t.amount, 0).toFixed(2)}
          </Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Active</Text>
          <Text style={styles.statValue}>{activeTxns.length}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Pending</Text>
          <Text style={styles.statValue}>
            {recentTxns.filter(t => t.status === 'Pending').length}
          </Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Completed</Text>
          <Text style={styles.statValue}>
            {recentTxns.filter(t => t.status === 'Released').length}
          </Text>
        </View>
      </View>

      {/* Recent Escrows */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Escrows</Text>
        <TouchableOpacity onPress={() => navigation.navigate('Transactions')}>
          <Text style={styles.viewAll}>View all</Text>
        </TouchableOpacity>
      </View>

      {recentTxns.length === 0 ? (
        <EmptyState icon="" title="No escrows yet"
          message="Create your first escrow transaction to start trading securely."
          actionLabel="Create Escrow" onAction={() => navigation.navigate('Transactions')} />
      ) : (
        recentTxns.map(txn => (
          <TouchableOpacity key={txn.id} style={styles.txnCard}
            onPress={() => navigation.navigate('Transactions', {
              screen: 'TransactionDetail', params: {id: txn.id}})}>
            <View style={styles.txnHeader}>
              <Text style={styles.txnRef}>{txn.reference}</Text>
              <StatusBadge status={txn.status} size="sm" />
            </View>
            <Text style={styles.txnAmount}>
              {txn.amount.toLocaleString()} <Text style={styles.txnCurrency}>{txn.currency}</Text>
            </Text>
            <View style={styles.txnMeta}>
              <Text style={styles.txnDate}>
                {new Date(txn.createdAt).toLocaleDateString('en-US', {
                  month: 'short', day: 'numeric', year: 'numeric'})}
              </Text>
              <Text style={styles.txnDesc}>{txn.description || ''}</Text>
            </View>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  greeting: {marginBottom: Spacing.xl},
  greetingSub: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginBottom: 2},
  greetingName: {fontSize: FontSize['5xl'], fontWeight: '700', color: Colors.light.text},
  // Wallet
  walletCard: {
    backgroundColor: '#0A2540', borderRadius: Radius.xl, padding: Spacing['2xl'],
    marginBottom: Spacing.lg, overflow: 'hidden',
  },
  walletLabel: {fontSize: FontSize.sm, color: 'rgba(255,255,255,0.65)', marginBottom: 4},
  walletBalance: {fontSize: 36, fontWeight: '700', color: '#fff', letterSpacing: -1},
  walletCurrency: {fontSize: FontSize.xl, fontWeight: '500', opacity: 0.7},
  walletStatus: {
    fontSize: 11, fontWeight: '600', textTransform: 'uppercase',
    backgroundColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill,
    alignSelf: 'flex-start', marginTop: Spacing.sm,
  },
  // Breakdown
  breakdown: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl},
  breakItem: {
    backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, width: '47%',
  },
  breakLabel: {fontSize: 11, fontWeight: '500', color: Colors.light.textMuted, textTransform: 'uppercase'},
  breakValue: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.light.text, marginTop: 4},
  // Actions
  actions: {flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.xl},
  actionBtn: {flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  actionBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.lg},
  actionBtnSecondary: {flex: 1, backgroundColor: '#0d1117', borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', minHeight: 48, justifyContent: 'center',
    borderWidth: 1, borderColor: '#30363d'},
  actionBtnSecondaryText: {color: Colors.light.text, fontWeight: '600', fontSize: FontSize.lg},
  // Stats
  sectionHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.xl, marginBottom: Spacing.md},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text,
    marginTop: Spacing.xl, marginBottom: Spacing.md},
  viewAll: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '500'},
  statGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  statCard: {
    backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg, width: '47%', marginBottom: Spacing.sm,
  },
  statLabel: {fontSize: FontSize.xs, color: Colors.light.textMuted, textTransform: 'uppercase'},
  statValue: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.light.text, marginTop: 4},
  // KYC Banner
  kycBanner: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(245,158,11,0.08)',
    borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)', borderRadius: Radius.lg,
    padding: Spacing.md, marginBottom: Spacing.xl, gap: Spacing.sm,
  },
  kycBannerIcon: {fontSize: 20},
  kycBannerTitle: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.warning},
  kycBannerText: {fontSize: 11, color: Colors.light.textSecondary, marginTop: 1},
  kycBannerArrow: {fontSize: 18, color: Colors.warning},
  // Trust Badge
  trustBadge: {
    backgroundColor: '#0f1525',
    borderWidth: 1,
    borderColor: '#1e2a45',
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.xl,
  },
  trustBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  trustBadgeAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trustBadgeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trustBadgeCircleRight: {
    marginLeft: -8,
  },
  trustBadgeCircleText: {
    color: '#000',
    fontWeight: '800',
    fontSize: 14,
  },
  trustBadgeInfo: {
    flex: 1,
  },
  trustBadgeTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.light.text,
    marginBottom: 1,
  },
  trustBadgeSub: {
    fontSize: 11,
    color: Colors.light.textSecondary,
  },
  trustBadgeArrow: {
    fontSize: 18,
    color: Colors.light.textMuted,
  },
  // Transaction Cards
  txnCard: {
    backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md,
  },
  txnHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm},
  txnRef: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  txnAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.light.text},
  txnCurrency: {fontSize: FontSize.md, fontWeight: '500', color: Colors.light.textSecondary},
  txnMeta: {flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm},
  txnDate: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  txnDesc: {fontSize: FontSize.xs, color: Colors.light.textMuted},
});
