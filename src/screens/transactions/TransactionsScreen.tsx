import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionResult} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import {parseDescription} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';

const TABS = ['All', 'Pending', 'Funded', 'InProgress', 'Delivered', 'Released', 'Cancelled'];
const ROLE_FILTERS = ['All', 'Buyer', 'Seller'];

export default function TransactionsScreen({navigation}: any) {
  const {user} = useAuth();
  const [txns, setTxns] = useState<TransactionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const data = await escrowApi.list();
      if (mountedRef.current) {
        setTxns(data.sort((a: any, b: any) =>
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

  const filtered = txns.filter(t => {
    if (activeTab !== 'All' && t.status !== activeTab) return false;
    if (roleFilter === 'Buyer' && t.buyerId !== user?.userId) return false;
    if (roleFilter === 'Seller' && t.sellerId !== user?.userId) return false;
    if (search) {
      const q = search.toLowerCase();
      return t.reference?.toLowerCase().includes(q) ||
        t.description?.toLowerCase().includes(q);
    }
    return true;
  });

  if (loading) return <SkeletonLoader />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
        tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}>
        <Text style={styles.back}> Back</Text>
      </TouchableOpacity>
      <View style={styles.header}>
        <Text style={styles.title}>Escrows</Text>
        <TouchableOpacity style={styles.newBtn}
          onPress={() => navigation.navigate('CreateEscrow')}>
          <Text style={styles.newBtnText}>+ New</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBar}>
        <TextInput style={styles.searchInput} value={search} onChangeText={setSearch}
          placeholder="Search by reference..." placeholderTextColor={Colors.dark.textMuted} />
      </View>

      {/* Role filter: All / Buyer / Seller */}
      <View style={styles.roleRow}>
        {ROLE_FILTERS.map(role => (
          <TouchableOpacity key={role}
            style={[styles.roleBtn, roleFilter === role && styles.roleBtnActive]}
            onPress={() => setRoleFilter(role)}>
            <Text style={[styles.roleBtnText, roleFilter === role && styles.roleBtnTextActive]}>{role}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {TABS.map(tab => (
          <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}>
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab === 'InProgress' ? 'In Progress' : tab}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <EmptyState icon="" title="No transactions found"
          message="Create a new escrow to start trading securely."
          actionLabel="Create Escrow" onAction={() => navigation.navigate('CreateEscrow')} />
      ) : (
        filtered.map(txn => (
          <TouchableOpacity key={txn.id} style={styles.txnCard}
            onPress={() => navigation.navigate('TransactionDetail', {id: txn.id})}>
            <View style={styles.txnHeader}>
              <Text style={styles.txnRef}>{txn.reference}</Text>
              <StatusBadge status={txn.displayStatus || txn.status} size="sm" />
            </View>
            <Text style={styles.txnAmount}>
              {txn.amount.toLocaleString()} <Text style={styles.txnCurrency}>{txn.currency}</Text>
            </Text>
            {txn.description && (() => {
              var p = parseDescription(txn.description);
              return (
                <View style={styles.descWrap}>
                  {p.category ? <Text style={styles.descCategory}>{p.category}</Text> : null}
                  <Text style={styles.txnDesc}>{p.text}</Text>
                </View>
              );
            })()}
            {txn.riderName ? (
              <View style={styles.riderRow}>
                <Text style={styles.riderLabel}>Rider:</Text>
                <Text style={styles.riderValue}>{txn.riderName}{txn.riderPhone ? ` (${txn.riderPhone})` : ''}</Text>
              </View>
            ) : null}
            <View style={styles.txnMeta}>
              <Text style={styles.txnDate}>
                {new Date(txn.createdAt).toLocaleDateString('en-US', {
                  month: 'short', day: 'numeric', year: 'numeric'})}
              </Text>
              <Text style={styles.txnMetaText}>{txn.timelineDays || '-'} days</Text>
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
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text},
  newBtn: {backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md},
  newBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.sm},
  searchBar: {marginBottom: Spacing.md},
  searchInput: {backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: '#30363d', marginRight: Spacing.sm},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.textSecondary},
  tabTextActive: {color: '#fff'},
  txnCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  txnHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  txnRef: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  txnAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.light.text},
  txnCurrency: {fontSize: FontSize.md, fontWeight: '500', color: Colors.light.textSecondary},
  txnDesc: {color: Colors.light.textSecondary, fontSize: FontSize.sm, marginTop: 4},
  descWrap: {marginBottom: 2},
  descCategory: {fontSize: 10, color: Colors.light.textMuted, marginBottom: 1},
  txnMeta: {flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm},
  txnDate: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  txnMetaText: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  roleRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  roleBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    borderColor: '#30363d',
  },
  roleBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  roleBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.light.textSecondary,
  },
  roleBtnTextActive: {
    color: '#000',
  },
  riderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: Colors.accentLight,
    borderRadius: Radius.sm,
  },
  riderLabel: {
    fontSize: FontSize.xs,
    color: Colors.accent,
    fontWeight: '600',
    marginRight: 4,
  },
  riderValue: {
    fontSize: FontSize.xs,
    color: Colors.light.text,
    fontWeight: '500',
  },
});
