import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult} from '../../types';
import {Icons} from '../../icons';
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
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icons.ArrowLeft size={18} color={Colors.accent} />
          <Text style={styles.back}> Back</Text>
        </TouchableOpacity>

        <View style={styles.header}>
          <Icons.Disputes size={28} color={Colors.dark.text} />
          <Text style={styles.title}>Disputes</Text>
        </View>

        {error && (
          <View style={styles.errorBanner}>
            <Icons.AlertTriangle size={28} color={Colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onRefresh}>
              <Icons.Refresh size={16} color="#fff" />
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
                <View style={styles.cardTxnRow}>
                  <Icons.Transactions size={12} color={Colors.dark.textMuted} />
                  <Text style={styles.txnRef}>Tx: {d.transactionId?.slice(0, 8)}...</Text>
                </View>
                <StatusBadge status={d.status} size="sm" />
              </View>
              <Text style={styles.reason}>{d.reason}</Text>
              <View style={styles.cardMeta}>
                <View style={styles.metaItem}>
                  <Icons.Clock size={11} color={Colors.dark.textMuted} />
                  <Text style={styles.date}> {new Date(d.createdAt).toLocaleDateString()}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Icons.Upload size={11} color={Colors.dark.textMuted} />
                  <Text style={styles.evidence}> {d.evidence?.length || 0}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Icons.Mail size={11} color={Colors.dark.textMuted} />
                  <Text style={styles.msgs}> {d.messages?.length || 0}</Text>
                </View>
              </View>
              <View style={styles.viewLinkRow}>
                <Text style={styles.viewLink}>View Details</Text>
                <Icons.ChevronRight size={14} color={Colors.accent} />
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {disputeInView && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Dispute Details</Text>
                <TouchableOpacity onPress={() => setDisputeInView(null)}>
                  <Icons.X size={24} color={Colors.dark.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Flag size={14} color={Colors.dark.textMuted} />
                    <Text style={styles.statCardLabel}>Status</Text>
                  </View>
                  <StatusBadge status={disputeInView.status} />
                  <Text style={styles.statCardSub}>Dispute status</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Transactions size={14} color={Colors.dark.textMuted} />
                    <Text style={styles.statCardLabel}>Transaction</Text>
                  </View>
                  <Text style={styles.statCardValue}>
                    {disputeInView.transactionId?.slice(0, 8)}...
                  </Text>
                  <Text style={styles.statCardSub}>Transaction ID</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Clock size={14} color={Colors.dark.textMuted} />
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
                  <Icons.CheckCircle size={16} color={Colors.success} />
                  <View style={styles.resolutionContent}>
                    <Text style={styles.resolutionLabel}>Resolution</Text>
                    <Text style={styles.resolutionValue}>{disputeInView.resolution}</Text>
                  </View>
                </View>
              )}

              {disputeInView.evidence?.length > 0 && (
                <>
                  <Text style={styles.modalSectionTitle}>Evidence ({disputeInView.evidence.length})</Text>
                  {disputeInView.evidence.map(ev => (
                    <View key={ev.id} style={styles.evidenceItem}>
                      <Icons.Upload size={16} color={Colors.accent} />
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
                <Icons.ChevronRight size={18} color="#000" />
                <Text style={styles.fullDetailBtnText}> Open Full Conversation</Text>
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
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500'},
  header: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text},
  hintText: {fontSize: FontSize.xs, color: Colors.dark.textMuted, fontStyle: 'italic', marginBottom: Spacing.md, paddingLeft: 4},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: Colors.dark.border, marginRight: Spacing.sm},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.dark.textSecondary},
  tabTextActive: {color: Colors.dark.textInverse},
  card: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  cardHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm, alignItems: 'center'},
  cardTxnRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  txnRef: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  reason: {fontSize: FontSize.md, fontWeight: '500', color: Colors.dark.text, marginBottom: Spacing.sm},
  cardMeta: {flexDirection: 'row', gap: Spacing.lg},
  metaItem: {flexDirection: 'row', alignItems: 'center'},
  date: {fontSize: 11, color: Colors.dark.textMuted},
  evidence: {fontSize: 11, color: Colors.dark.textMuted},
  msgs: {fontSize: 11, color: Colors.dark.textMuted},
  viewLinkRow: {flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: Spacing.sm},
  viewLink: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600'},
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: Colors.danger,
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, alignItems: 'center'},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500', marginBottom: Spacing.md, lineHeight: 22},
  retryBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.danger, borderRadius: Radius.pill, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm},
  retryBtnText: {color: '#fff', fontWeight: '700', fontSize: FontSize.sm},
  modalOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Colors.dark.bgSecondary, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.dark.border, borderBottomWidth: 0,
    padding: Spacing.xl, paddingBottom: 40, maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {
    backgroundColor: Colors.dark.bg, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.md, padding: Spacing.md, width: '31%',
  },
  statCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: Spacing.xs},
  statCardLabel: {fontSize: 10, fontWeight: '600', color: Colors.dark.textMuted},
  statCardSub: {fontSize: 9, color: Colors.dark.textMuted, marginTop: 2},
  statCardValue: {fontSize: 13, fontWeight: '600', color: Colors.dark.text, fontFamily: 'monospace'},
  statCardDate: {fontSize: 11, fontWeight: '600', color: Colors.dark.text},
  modalSectionTitle: {
    fontSize: FontSize.sm, fontWeight: '600', color: Colors.dark.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, marginTop: Spacing.md,
  },
  reasonFull: {fontSize: FontSize.md, color: Colors.dark.text, lineHeight: 20, marginBottom: Spacing.lg},
  resolutionBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.successLight, borderWidth: 1, borderColor: Colors.success,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg,
  },
  resolutionContent: {flex: 1},
  resolutionLabel: {fontSize: FontSize.xs, fontWeight: '600', color: Colors.success, marginBottom: 2},
  resolutionValue: {fontSize: FontSize.md, color: Colors.dark.text, fontWeight: '500'},
  evidenceItem: {
    flexDirection: 'row', gap: Spacing.md, alignItems: 'center',
    backgroundColor: Colors.dark.bg, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
  },
  evidenceDesc: {fontSize: FontSize.sm, color: Colors.dark.text, fontWeight: '500'},
  evidenceMeta: {fontSize: 11, color: Colors.dark.textMuted, marginTop: 2},
  fullDetailBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md,
    marginTop: Spacing.md, marginBottom: Spacing.md,
  },
  fullDetailBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  modalCloseBtn: {
    borderWidth: 1.5, borderColor: Colors.dark.border, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm,
  },
  modalCloseBtnText: {color: Colors.dark.textSecondary, fontWeight: '600', fontSize: FontSize.md},
});
