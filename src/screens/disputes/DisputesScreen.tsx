import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function DisputesScreen({navigation}: any) {
  const [disputes, setDisputes] = useState<DisputeResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState<string | null>(null);
  const [disputeInView, setDisputeInView] = useState<DisputeResult | null>(null);
  const mountedRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      const d = await disputeApi.list();
      if (mountedRef.current) {
        setDisputes(d);
        setError(null);
      }
    } catch {
      if (mountedRef.current) {
        setError('Failed to load disputes. Pull down to retry.');
      }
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

  const openDetailModal = async (d: DisputeResult) => {
    try {
      const full = await disputeApi.get(d.id);
      setDisputeInView(full);
    } catch {
      setDisputeInView(d);
    }
  };

  const filtered = filter === 'All'
    ? disputes
    : disputes.filter(d => d.status === filter);

  if (loading) return <SkeletonLoader />;

  return (
    <View style={{flex: 1, backgroundColor: '#000'}}>
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>← Back</Text></TouchableOpacity>

        <View style={styles.header}>
          <Text style={styles.title}>Disputes</Text>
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

        {filtered.length > 0 && (
          <Text style={styles.hintText}>
            Disputes can only be opened from the transaction detail page.
          </Text>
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
            message="Disputes can only be opened from the transaction detail page if there's an issue with an active escrow." />
        ) : (
          filtered.map(d => (
            <TouchableOpacity key={d.id} style={styles.card}
              onPress={() => openDetailModal(d)}>
              <View style={styles.cardHeader}>
                <Text style={styles.txnRef}>Tx: {d.transactionId?.slice(0, 8)}...</Text>
                <StatusBadge status={d.status} size="sm" />
              </View>
              <Text style={styles.reason}>{d.reason}</Text>
              <View style={styles.cardMeta}>
                <Text style={styles.date}>Opened {new Date(d.createdAt).toLocaleDateString()}</Text>
                <Text style={styles.evidence}>{d.evidence?.length || 0} files</Text>
                <Text style={styles.msgs}>{d.messages?.length || 0} msgs</Text>
              </View>
              <Text style={styles.viewLink}>View Details →</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {/* Detail Modal — stat cards style matching web frontend */}
      {disputeInView && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Dispute Details</Text>
                <TouchableOpacity onPress={() => setDisputeInView(null)}>
                  <Text style={styles.modalClose}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Text style={styles.statCardIcon}>⚖️</Text>
                    <Text style={styles.statCardLabel}>Status</Text>
                  </View>
                  <StatusBadge status={disputeInView.status} />
                  <Text style={styles.statCardSub}>Dispute status</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Text style={styles.statCardIcon}>📋</Text>
                    <Text style={styles.statCardLabel}>Transaction</Text>
                  </View>
                  <Text style={styles.statCardValue}>
                    {disputeInView.transactionId?.slice(0, 8)}...
                  </Text>
                  <Text style={styles.statCardSub}>Transaction ID</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Text style={styles.statCardIcon}>⏰</Text>
                    <Text style={styles.statCardLabel}>Opened</Text>
                  </View>
                  <Text style={styles.statCardDate}>
                    {new Date(disputeInView.createdAt).toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}
                  </Text>
                  <Text style={styles.statCardSub}>
                    {disputeInView.resolvedAt
                      ? `Resolved: ${new Date(disputeInView.resolvedAt).toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}`
                      : ''}
                  </Text>
                </View>
              </View>

              <Text style={styles.modalSectionTitle}>Reason</Text>
              <Text style={styles.reasonFull}>{disputeInView.reason}</Text>

              {disputeInView.resolution && (
                <View style={styles.resolutionBanner}>
                  <Text style={styles.resolutionLabel}>Resolution</Text>
                  <Text style={styles.resolutionValue}>{disputeInView.resolution}</Text>
                </View>
              )}

              {disputeInView.evidence?.length > 0 && (
                <>
                  <Text style={styles.modalSectionTitle}>Evidence ({disputeInView.evidence.length})</Text>
                  {disputeInView.evidence.map(ev => (
                    <View key={ev.id} style={styles.evidenceItem}>
                      <Text style={styles.evidenceIcon}>📎</Text>
                      <View>
                        <Text style={styles.evidenceDesc}>{ev.description || 'Evidence file'}</Text>
                        <Text style={styles.evidenceMeta}>{new Date(ev.uploadedAt).toLocaleDateString()}</Text>
                      </View>
                    </View>
                  ))}
                </>
              )}

              <TouchableOpacity style={styles.fullDetailBtn}
                onPress={() => {
                  setDisputeInView(null);
                  navigation.navigate('DisputeDetail', {id: disputeInView.id});
                }}>
                <Text style={styles.fullDetailBtnText}>Open Full Conversation</Text>
              </TouchableOpacity>
            </ScrollView>

            <TouchableOpacity style={styles.modalCloseBtn}
              onPress={() => setDisputeInView(null)}>
              <Text style={styles.modalCloseBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text},
  hintText: {fontSize: FontSize.xs, color: Colors.light.textMuted, fontStyle: 'italic', marginBottom: Spacing.md, paddingLeft: 4},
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
  viewLink: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600', marginTop: Spacing.sm},
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, alignItems: 'center'},
  errorIcon: {fontSize: 28, marginBottom: Spacing.sm},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500', marginBottom: Spacing.md, lineHeight: 22},
  retryBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.danger, borderRadius: Radius.pill, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm},
  retryBtnIcon: {color: '#fff', fontSize: FontSize.lg, fontWeight: '700'},
  retryBtnText: {color: '#fff', fontWeight: '700', fontSize: FontSize.sm},
  // Detail Modal
  modalOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#0f1525', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    borderWidth: 1, borderColor: '#1e2a45', borderBottomWidth: 0,
    padding: Spacing.xl, paddingBottom: 40, maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.light.text},
  modalClose: {fontSize: 24, color: Colors.light.textMuted, padding: 4},
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {
    backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, width: '31%',
  },
  statCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: Spacing.xs},
  statCardIcon: {fontSize: 14},
  statCardLabel: {fontSize: 10, fontWeight: '600', color: Colors.light.textMuted},
  statCardSub: {fontSize: 9, color: Colors.light.textMuted, marginTop: 2},
  statCardValue: {fontSize: 13, fontWeight: '600', color: Colors.light.text, fontFamily: 'monospace'},
  statCardDate: {fontSize: 11, fontWeight: '600', color: Colors.light.text},
  modalSectionTitle: {
    fontSize: FontSize.sm, fontWeight: '600', color: Colors.light.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, marginTop: Spacing.md,
  },
  reasonFull: {fontSize: FontSize.md, color: Colors.light.text, lineHeight: 20, marginBottom: Spacing.lg},
  resolutionBanner: {
    backgroundColor: 'rgba(34,197,94,0.08)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.2)',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg,
  },
  resolutionLabel: {fontSize: FontSize.xs, fontWeight: '600', color: Colors.success, marginBottom: 2},
  resolutionValue: {fontSize: FontSize.md, color: Colors.light.text, fontWeight: '500'},
  evidenceItem: {
    flexDirection: 'row', gap: Spacing.md, alignItems: 'center',
    backgroundColor: '#0d1117', borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
  },
  evidenceIcon: {fontSize: 16},
  evidenceDesc: {fontSize: FontSize.sm, color: Colors.light.text, fontWeight: '500'},
  evidenceMeta: {fontSize: 11, color: Colors.light.textMuted, marginTop: 2},
  fullDetailBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md,
    alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.md,
  },
  fullDetailBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  modalCloseBtn: {
    borderWidth: 1.5, borderColor: '#30363d', borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm,
  },
  modalCloseBtnText: {color: Colors.light.textSecondary, fontWeight: '600', fontSize: FontSize.md},
});
