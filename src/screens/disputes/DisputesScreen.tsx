import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, RefreshControl, Alert, ActivityIndicator,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {escrowApi} from '../../api/escrow';
import {DisputeResult} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function DisputesScreen({navigation}: any) {
  const [disputes, setDisputes] = useState<DisputeResult[]>([]);
  const [txns, setTxns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('All');
  const [showNewForm, setShowNewForm] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    // Load disputes and escrows independently so one failure doesn't block the other
    let hadError = false;

    const d = await disputeApi.list().catch(() => {
      hadError = true;
      return [] as DisputeResult[];
    });
    if (mountedRef.current) setDisputes(d);

    const t = await escrowApi.list().catch(() => {
      hadError = true;
      return [];
    });
    if (mountedRef.current) {
      setTxns(Array.isArray(t)
        ? t.filter((tx: any) =>
            ['Funded', 'InProgress', 'Delivered'].includes(tx.status))
        : []);
    }

    if (mountedRef.current) {
      setError(hadError ? 'Failed to load some data. Pull down to retry.' : null);
    }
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
    setError(null);
    await loadData();
    setRefreshing(false);
  };

  const handleOpenDispute = async () => {
    if (!selectedTxn || !disputeReason.trim()) {
      Alert.alert('Error', 'Select a transaction and provide a reason');
      return;
    }
    setSubmitting(true);
    try {
      await disputeApi.open(selectedTxn, disputeReason);
      setShowNewForm(false);
      setSelectedTxn('');
      setDisputeReason('');
      await loadData();
      Alert.alert('Success', 'Dispute opened successfully');
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error || e.message || 'Failed to open dispute');
    }
    setSubmitting(false);
  };

  const filtered = filter === 'All'
    ? disputes
    : disputes.filter(d => d.status === filter);

  if (loading) return <SkeletonLoader />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <View style={styles.header}>
        <Text style={styles.title}>Disputes</Text>
        {!showNewForm && (
          <TouchableOpacity style={styles.newBtn} onPress={() => setShowNewForm(true)}>
            <Text style={styles.newBtnText}>+ Open</Text>
          </TouchableOpacity>
        )}
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={onRefresh}>
            <Text style={styles.retryBtnIcon}>↻</Text>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {showNewForm && (
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Open a Dispute</Text>
          <Text style={styles.label}>Transaction</Text>
          {txns.map(tx => (
            <TouchableOpacity key={tx.id}
              style={[styles.selectOption, selectedTxn === tx.id && styles.selectActive]}
              onPress={() => setSelectedTxn(tx.id)}>
              <Text style={[styles.selectText, selectedTxn === tx.id && styles.selectTextActive]}>
                {tx.reference}  {tx.amount.toLocaleString()} {tx.currency}
              </Text>
            </TouchableOpacity>
          ))}
          {txns.length === 0 && <Text style={styles.emptyTxns}>No active transactions to dispute</Text>}
          <Text style={[styles.label, {marginTop: Spacing.md}]}>Reason</Text>
          <TextInput style={[styles.input, {minHeight: 80}]} value={disputeReason}
            onChangeText={setDisputeReason} multiline
            placeholder="Describe the issue..." placeholderTextColor={Colors.dark.textMuted} />
          <View style={styles.formActions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowNewForm(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.submitBtn, submitting && {opacity: 0.5}]}
              onPress={handleOpenDispute} disabled={submitting}>
              {submitting ? <ActivityIndicator color="#000" size="small" /> :
                <Text style={styles.submitBtnText}>Submit</Text>}
            </TouchableOpacity>
          </View>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {['All', 'Open', 'UnderReview', 'Resolved', 'Dismissed'].map(tab => (
          <TouchableOpacity key={tab} style={[styles.tab, filter === tab && styles.tabActive]}
            onPress={() => setFilter(tab)}>
            <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {filtered.length === 0 ? (
        <EmptyState icon="" title="No disputes"
          message="Disputes you open will appear here."
          actionLabel="Open a Dispute" onAction={() => setShowNewForm(true)} />
      ) : (
        filtered.map(d => (
          <TouchableOpacity key={d.id} style={styles.card}
            onPress={() => navigation.navigate('DisputeDetail', {id: d.id})}>
            <View style={styles.cardHeader}>
              <Text style={styles.txnRef}>Tx: {d.transactionId?.slice(0, 8)}...</Text>
              <StatusBadge status={d.status} size="sm" />
            </View>
            <Text style={styles.reason}>{d.reason}</Text>
            <View style={styles.cardMeta}>
              <Text style={styles.date}>Opened {new Date(d.createdAt).toLocaleDateString()}</Text>
              <Text style={styles.evidence}>{d.evidence?.length || 0} files</Text>
              <Text style={styles.msgs}>{d.messages?.length || 0} messages</Text>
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
  newBtn: {backgroundColor: Colors.danger, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md},
  newBtnText: {color: '#fff', fontWeight: '700', fontSize: FontSize.sm},
  // Form
  formCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  formTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md},
  label: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.textSecondary, marginBottom: 4},
  selectOption: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  selectActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  selectText: {color: Colors.light.text, fontSize: FontSize.sm},
  selectTextActive: {color: Colors.accent, fontWeight: '600'},
  emptyTxns: {color: Colors.light.textMuted, fontSize: FontSize.sm, fontStyle: 'italic', marginBottom: Spacing.md},
  input: {backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md},
  formActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  cancelBtn: {flex: 1, backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center'},
  cancelBtnText: {color: Colors.light.textSecondary, fontWeight: '600'},
  submitBtn: {flex: 1, backgroundColor: Colors.danger, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center'},
  submitBtnText: {color: '#fff', fontWeight: '700'},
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
  txnRef: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  reason: {fontSize: FontSize.md, fontWeight: '500', color: Colors.light.text, marginBottom: Spacing.sm},
  cardMeta: {flexDirection: 'row', justifyContent: 'space-between'},
  date: {fontSize: 11, color: Colors.light.textMuted},
  evidence: {fontSize: 11, color: Colors.light.textMuted},
  msgs: {fontSize: 11, color: Colors.light.textMuted},
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, alignItems: 'center'},
  errorIcon: {fontSize: 28, marginBottom: Spacing.sm},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500', marginBottom: Spacing.md, lineHeight: 22},
  retryBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.danger, borderRadius: Radius.pill, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm},
  retryBtnIcon: {color: '#fff', fontSize: FontSize.lg, fontWeight: '700'},
  retryBtnText: {color: '#fff', fontWeight: '700', fontSize: FontSize.sm},
});
