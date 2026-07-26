import React, {useState, useEffect, useCallback, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl} from 'react-native';
import {walletApi} from '../../api/wallet';
import {WalletResult, WalletTransaction} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

export default function WalletScreen() {
  const [wallet, setWallet] = useState<WalletResult | null>(null);
  const [txns, setTxns] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const [w, t] = await Promise.all([walletApi.getBalance(), walletApi.getTransactions(1, 20)]);
      if (mountedRef.current) {
        setWallet(w);
        setTxns(t);
        setHasMore(t.length >= 20);
        setPage(1);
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

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const data = await walletApi.getTransactions(next, 20);
      setTxns(prev => [...prev, ...data]);
      setHasMore(data.length >= 20);
      setPage(next);
    } catch {}
    setLoadingMore(false);
  };

  if (loading) return <LoadingSpinner />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      {wallet && (
        <>
          <View style={styles.walletCard}>
            <View style={styles.walletHeader}>
              <View><Text style={styles.walletLabel}>Available Balance</Text>
                <Text style={styles.walletBalance}>{wallet.balance.toLocaleString(undefined, {minimumFractionDigits: 2})}
                  <Text style={styles.walletCurrency}> {wallet.currency}</Text></Text></View>
              <Text style={styles.walletStatus}>{wallet.status}</Text>
            </View>
          </View>
          <View style={styles.breakdown}>
            {[
              {l: 'Available', v: wallet.balance.toFixed(2), c: Colors.light.text},
              {l: 'Locked', v: wallet.lockedBalance?.toFixed(2) || '0.00', c: Colors.escrow},
              {l: 'Pending', v: wallet.pendingBalance?.toFixed(2) || '0.00', c: Colors.warning},
              {l: 'Withdrawable', v: wallet.balance.toFixed(2), c: Colors.success},
            ].map((item, i) => (
              <View key={i} style={styles.breakItem}>
                <Text style={styles.breakLabel}>{item.l}</Text>
                <Text style={[styles.breakValue, {color: item.c}]}>{item.v}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      <Text style={styles.sectionTitle}>Transaction History</Text>
      {txns.length === 0 ? (
        <EmptyState icon="" title="No transactions" message="Your wallet activity will appear here." />
      ) : (
        txns.map(tx => {
          const isCredit = tx.type.toLowerCase() === 'credit';
          return (
            <View key={tx.id} style={styles.txCard}>
              <View style={styles.txRow}>
                <View style={styles.txInfo}>
                  <View style={styles.txTypeRow}>
                    <Text style={[styles.txBadge, {backgroundColor: isCredit ? 'rgba(63,185,80,0.15)' : 'rgba(248,81,73,0.15)'}]}>
                      <Text style={{color: isCredit ? Colors.success : Colors.danger, fontWeight: '600', fontSize: 11}}> {tx.type} </Text>
                    </Text>
                    <Text style={styles.txRef}>{tx.reference}</Text>
                  </View>
                  <Text style={styles.txDesc}>{tx.description || ''}</Text>
                  <Text style={styles.txDate}>{new Date(tx.createdAt).toLocaleDateString()}</Text>
                </View>
                <Text style={[styles.txAmount, {color: isCredit ? Colors.success : Colors.danger}]}>
                  {isCredit ? '+' : '-'}{tx.amount.toFixed(2)}
                </Text>
              </View>
              <Text style={styles.txBal}>Bal: {tx.balanceAfter.toFixed(2)}</Text>
            </View>
          );
        })
      )}
      {hasMore && (
        <TouchableOpacity style={styles.loadMore} onPress={loadMore} disabled={loadingMore}>
          <Text style={styles.loadMoreText}>{loadingMore ? 'Loading...' : 'Load More'}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  walletCard: {backgroundColor: '#0A2540', borderRadius: Radius.xl, padding: Spacing['2xl'], marginBottom: Spacing.lg, overflow: 'hidden'},
  walletHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'},
  walletLabel: {fontSize: FontSize.sm, color: 'rgba(255,255,255,0.65)', marginBottom: 4},
  walletBalance: {fontSize: 36, fontWeight: '700', color: '#fff', letterSpacing: -1},
  walletCurrency: {fontSize: FontSize.xl, fontWeight: '500', opacity: 0.7},
  walletStatus: {fontSize: 11, fontWeight: '600', backgroundColor: 'rgba(255,255,255,0.1)',
    color: 'rgba(255,255,255,0.8)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill},
  breakdown: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl},
  breakItem: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, width: '47%'},
  breakLabel: {fontSize: 11, fontWeight: '500', color: Colors.light.textMuted, textTransform: 'uppercase'},
  breakValue: {fontSize: FontSize.xl, fontWeight: '700', marginTop: 4},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md, marginTop: Spacing.md},
  txCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.sm},
  txRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'},
  txInfo: {flex: 1},
  txTypeRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 4},
  txBadge: {borderRadius: Radius.pill, overflow: 'hidden'},
  txRef: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  txDesc: {fontSize: FontSize.xs, color: Colors.light.textSecondary, marginTop: 2},
  txDate: {fontSize: 11, color: Colors.light.textMuted, marginTop: 4},
  txAmount: {fontSize: FontSize.xl, fontWeight: '700'},
  txBal: {fontSize: 11, color: Colors.light.textMuted, marginTop: 4},
  loadMore: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm},
  loadMoreText: {color: Colors.accent, fontWeight: '600', fontSize: FontSize.md},
});
