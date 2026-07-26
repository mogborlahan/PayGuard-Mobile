import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionResult} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

const FILTERS = ['All', 'Active', 'Pending', 'Completed'];
const ACTIVE_STATUSES = ['Funded', 'InProgress', 'Delivered'];

function getProgress(status: string): number {
  switch (status) {
    case 'Pending': return 10;
    case 'AwaitingFunding': return 20;
    case 'Funded': return 30;
    case 'InProgress': return 50;
    case 'Delivered': return 70;
    case 'Released': return 100;
    case 'Completed': return 100;
    default: return 5;
  }
}

export default function ContractsScreen({navigation}: any) {
  const [contracts, setContracts] = useState<TransactionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('All');
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const data = await escrowApi.list();
      if (mountedRef.current) {
        setContracts(data.sort((a: any, b: any) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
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

  const filtered = contracts.filter(c => {
    if (filter === 'Active') return ACTIVE_STATUSES.includes(c.status);
    if (filter === 'Pending') return c.status === 'Pending';
    if (filter === 'Completed') return c.status === 'Released';
    return true;
  });

  const stats = {
    active: contracts.filter(c => ACTIVE_STATUSES.includes(c.status)).length,
    pending: contracts.filter(c => c.status === 'Pending').length,
    completed: contracts.filter(c => c.status === 'Released').length,
    totalValue: contracts.reduce((s, c) => s + c.amount, 0),
    escrowBalance: contracts.filter(c => ACTIVE_STATUSES.includes(c.status)).reduce((s, c) => s + c.amount, 0),
  };

  if (loading) return <SkeletonLoader />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <View style={styles.header}>
        <Text style={styles.title}>Contracts</Text>
        <TouchableOpacity style={styles.newBtn}
          onPress={() => navigation.navigate('CreatePaymentLink')}>
          <Text style={styles.newBtnText}>+ New</Text>
        </TouchableOpacity>
      </View>

      {/* Stats grid */}
      {contracts.length > 0 && (
        <View style={styles.statGrid}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Active</Text>
            <Text style={styles.statValue}>{stats.active}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Pending</Text>
            <Text style={styles.statValue}>{stats.pending}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Completed</Text>
            <Text style={styles.statValue}>{stats.completed}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Value</Text>
            <Text style={[styles.statValue, {fontSize: 14}]}>
              {stats.totalValue.toLocaleString()}
            </Text>
          </View>
        </View>
      )}

      {/* Filter tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {FILTERS.map(tab => (
          <TouchableOpacity key={tab}
            style={[styles.tab, filter === tab && styles.tabActive]}
            onPress={() => setFilter(tab)}>
            <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <EmptyState icon="" title="No contracts found"
          message="Create an escrow contract to securely trade with buyers and sellers."
          actionLabel="Create Contract"
          onAction={() => navigation.navigate('CreatePaymentLink')} />
      ) : (
        filtered.map(contract => {
          const progress = getProgress(contract.status);
          const isActive = ACTIVE_STATUSES.includes(contract.status);
          return (
            <TouchableOpacity key={contract.id} style={styles.card}
              onPress={() => navigation.navigate('Transactions', {screen: 'TransactionDetail', params: {id: contract.id}})}>
              {/* Header */}
              <View style={styles.cardHeader}>
                <Text style={styles.ref}>{contract.reference}</Text>
                <StatusBadge status={contract.status} size="sm" />
              </View>

              {/* Amount & Description */}
              <Text style={styles.amount}>
                {contract.amount.toLocaleString()}{' '}
                <Text style={styles.currency}>{contract.currency}</Text>
              </Text>
              {contract.description && (
                <Text style={styles.desc} numberOfLines={2}>{contract.description}</Text>
              )}

              {/* Progress bar */}
              <View style={styles.progressRow}>
                <View style={styles.progressBar}>
                  <View style={[
                    styles.progressFill,
                    {width: `${progress}%`},
                    progress >= 100 && {backgroundColor: Colors.success},
                  ]} />
                </View>
                <Text style={styles.progressPct}>{progress}%</Text>
              </View>

              {/* Footer */}
              <View style={styles.footer}>
                <Text style={styles.date}>
                  {new Date(contract.createdAt).toLocaleDateString('en-US', {
                    month: 'short', day: 'numeric', year: 'numeric'})}
                </Text>
                <Text style={styles.timeline}>{contract.timelineDays || '-'} days</Text>
                {isActive && (
                  <Text style={styles.escrowBadge}> Escrow Protected</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text},
  newBtn: {backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md},
  newBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.sm},
  // Stats
  statGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, width: '48%'},
  statLabel: {fontSize: 11, fontWeight: '500', color: Colors.light.textMuted, textTransform: 'uppercase'},
  statValue: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.light.text, marginTop: 4},
  // Tabs
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: '#30363d', marginRight: Spacing.sm},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.textSecondary},
  tabTextActive: {color: '#fff'},
  // Cards
  card: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  cardHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  ref: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  amount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.light.text, marginBottom: 4},
  currency: {fontSize: FontSize.md, fontWeight: '500', color: Colors.light.textSecondary},
  desc: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 18, marginBottom: Spacing.sm},
  // Progress
  progressRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm},
  progressBar: {flex: 1, height: 6, backgroundColor: '#0d1117', borderRadius: 3, overflow: 'hidden'},
  progressFill: {height: '100%', backgroundColor: Colors.accent, borderRadius: 3},
  progressPct: {fontSize: 11, color: Colors.light.textMuted, fontWeight: '600'},
  // Footer
  footer: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  date: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  timeline: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  escrowBadge: {fontSize: 10, color: Colors.escrow, fontWeight: '600',
    backgroundColor: Colors.escrowLight, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: Radius.pill, overflow: 'hidden'},
});
