import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {TransactionResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import {parseDescription} from '../../utils/transaction';
import {useAuth} from '../../context/AuthContext';

const TABS = ['All', 'Pending', 'Funded', 'InProgress', 'Delivered', 'Released', 'Cancelled'];
const ROLE_FILTERS = ['All', 'Buyer', 'Seller'];
const PAGE_SIZE = 20;

export default function TransactionsScreen({navigation}: any) {
  const {user} = useAuth();
  const [txns, setTxns] = useState<TransactionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const mountedRef = useRef(true);

  const loadData = useCallback(async (pageNum = 1, append = false) => {
    const role = roleFilter === 'All' ? undefined : roleFilter.toLowerCase() as 'buyer' | 'seller';
    const status = activeTab === 'All' ? undefined : activeTab;
    try {
      const data = await escrowApi.list({
        role,
        page: pageNum,
        pageSize: PAGE_SIZE,
        status,
      });
      if (mountedRef.current) {
        const sorted = (Array.isArray(data) ? data : []).sort((a: any, b: any) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        if (append) {
          setTxns(prev => [...prev, ...sorted]);
        } else {
          setTxns(sorted);
        }
        setHasMore(Array.isArray(data) && data.length === PAGE_SIZE);
        setPage(pageNum);
      }
    } catch {
      if (!append && mountedRef.current) {
        setTxns([]);
      }
    }
  }, [roleFilter, activeTab]);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      await loadData(1);
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData(1);
    setRefreshing(false);
  };

  const onLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    await loadData(page + 1, true);
    setLoadingMore(false);
  };

  const filtered = txns.filter(t => {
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
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
        <Icons.ArrowLeft size={18} color={Colors.accent} />
        <Text style={styles.back}> Back</Text>
      </TouchableOpacity>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Icons.Transactions size={24} color={Colors.dark.text} />
          <Text style={styles.title}>Escrows</Text>
        </View>
        <TouchableOpacity style={styles.newBtn}
          onPress={() => navigation.navigate('CreateEscrow')}>
          <Icons.PlusCircle size={16} color="#000" />
          <Text style={styles.newBtnText}> New</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBar}>
        <Icons.Search size={16} color={Colors.dark.textMuted} />
        <TextInput style={styles.searchInput} value={search} onChangeText={setSearch}
          placeholder="Search by reference..." placeholderTextColor={Colors.dark.textMuted} />
      </View>

      <View style={styles.roleRow}>
        {ROLE_FILTERS.map(role => (
          <TouchableOpacity key={role}
            style={[styles.roleBtn, roleFilter === role && styles.roleBtnActive]}
            onPress={() => {
              setRoleFilter(role);
              setPage(1);
              setHasMore(true);
            }}>
            <Text style={[styles.roleBtnText, roleFilter === role && styles.roleBtnTextActive]}>{role}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {TABS.map(tab => (
          <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => {
              setActiveTab(tab);
              setPage(1);
              setHasMore(true);
            }}>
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
                <Icons.Users size={12} color={Colors.accent} />
                <Text style={styles.riderLabel}> Rider:</Text>
                <Text style={styles.riderValue}>{txn.riderName}{txn.riderPhone ? ` (${txn.riderPhone})` : ''}</Text>
              </View>
            ) : null}
            <View style={styles.txnMeta}>
              <View style={styles.metaItem}>
                <Icons.Clock size={12} color={Colors.dark.textMuted} />
                <Text style={styles.txnDate}>
                  {' '}{new Date(txn.createdAt).toLocaleDateString('en-US', {
                    month: 'short', day: 'numeric', year: 'numeric'})}
                </Text>
              </View>
              <Text style={styles.txnMetaText}>{txn.timelineDays || '-'} days</Text>
            </View>
          </TouchableOpacity>
        ))
      )}

      {hasMore && (
        <TouchableOpacity style={styles.loadMoreBtn} onPress={onLoadMore} disabled={loadingMore}>
          {loadingMore ? (
            <ActivityIndicator color={Colors.accent} size="small" />
          ) : (
            <Text style={styles.loadMoreText}>Load More</Text>
          )}
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500'},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl},
  headerTitleRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text},
  newBtn: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md},
  newBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.sm},
  searchBar: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.dark.bgSecondary,
    borderWidth: 1.5, borderColor: Colors.dark.border, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, marginBottom: Spacing.md},
  searchInput: {flex: 1, paddingVertical: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md, marginLeft: Spacing.sm},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: Colors.dark.border, marginRight: Spacing.sm},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.dark.textSecondary},
  tabTextActive: {color: Colors.dark.textInverse},
  txnCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  txnHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  txnRef: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  txnAmount: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.dark.text},
  txnCurrency: {fontSize: FontSize.md, fontWeight: '500', color: Colors.dark.textSecondary},
  txnDesc: {color: Colors.dark.textSecondary, fontSize: FontSize.sm, marginTop: 4},
  descWrap: {marginBottom: 2},
  descCategory: {fontSize: 10, color: Colors.dark.textMuted, marginBottom: 1},
  txnMeta: {flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm},
  metaItem: {flexDirection: 'row', alignItems: 'center'},
  txnDate: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  txnMetaText: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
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
    borderColor: Colors.dark.border,
  },
  roleBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  roleBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.dark.textSecondary,
  },
  roleBtnTextActive: {
    color: Colors.dark.textInverse,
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
    color: Colors.dark.text,
    fontWeight: '500',
  },
  loadMoreBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    marginTop: Spacing.sm,
  },
  loadMoreText: {
    color: Colors.accent,
    fontSize: FontSize.md,
    fontWeight: '600',
  },
});
