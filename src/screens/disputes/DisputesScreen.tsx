import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, FlatList,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, TouchSlop, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import StatusBadge from '../../components/StatusBadge';
import SkeletonLoader from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import {useSnapStrip} from '../../hooks/useSnapStrip';

export default function DisputesScreen({navigation}: any) {
  const [disputes, setDisputes] = useState<DisputeResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState<string | null>(null);
  const [disputeInView, setDisputeInView] = useState<DisputeResult | null>(null);
  const mountedRef = useRef(true);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  // Scroll-snap for the status filter tab strip
  const tabsSnap = useSnapStrip(0);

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
      <FlatList
        data={filtered}
        keyExtractor={(d: DisputeResult) => d.id}
        initialNumToRender={12}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
        }
        ListHeaderComponent={
          <>
        <View style={styles.header}>
          <Icons.Disputes size={28} color={colors.text} />
          <Text style={styles.title}>Disputes</Text>
        </View>

        {error && (
          <View style={styles.errorBanner}>
            <Icons.AlertTriangle size={28} color={Colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onRefresh}
              accessibilityRole="button" accessibilityLabel="Try again">
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        )}

        {filtered.length > 0 && (
          <Text style={styles.hintText}>
            Disputes can only be opened from the transaction detail page.
          </Text>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}
          onLayout={e => tabsSnap.setViewport(e.nativeEvent.layout.width)}
          {...tabsSnap.snapProps}
          contentContainerStyle={{paddingRight: tabsSnap.contentPad}}>
          {['All', 'Open', 'UnderReview', 'Resolved', 'Dismissed'].map(tab => (
            <TouchableOpacity key={tab} style={[styles.tab, filter === tab && styles.tabActive]}
              onPress={() => setFilter(tab)} hitSlop={TouchSlop.compact}
              onLayout={e => tabsSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
              accessibilityRole="button" accessibilityState={{selected: filter === tab}}
              accessibilityLabel={`Filter disputes: ${tab}`}>
              <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>{tab}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
          </>
        }
        ListEmptyComponent={
          <EmptyState icon="" title="No disputes"
            message="Disputes can only be opened from the transaction detail page if there's an issue with an active escrow." />
        }
        renderItem={({item}) => (
          <TouchableOpacity style={styles.card}
            onPress={() => openDetailModal(item)}
            accessibilityRole="button" accessibilityLabel={`View dispute: ${item.reason}`}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTxnRow}>
                <Icons.Transactions size={12} color={colors.textMuted} />
                <Text style={styles.txnRef}>Tx: {item.transactionId?.slice(0, 8)}...</Text>
              </View>
              <StatusBadge status={item.status} size="sm" />
            </View>
            <Text style={styles.reason}>{item.reason}</Text>
            <View style={styles.cardMeta}>
              <View style={styles.metaItem}>
                <Icons.Clock size={11} color={colors.textMuted} />
                <Text style={styles.date}> {new Date(item.createdAt).toLocaleDateString()}</Text>
              </View>
              <View style={styles.metaItem}>
                <Icons.Upload size={11} color={colors.textMuted} />
                <Text style={styles.evidence}> {item.evidence?.length || 0}</Text>
              </View>
              <View style={styles.metaItem}>
                <Icons.Mail size={11} color={colors.textMuted} />
                <Text style={styles.msgs}> {item.messages?.length || 0}</Text>
              </View>
            </View>
            <View style={styles.viewLinkRow}>
              <Text style={styles.viewLink}>View Details</Text>
              <Icons.ChevronRight size={14} color={Colors.accent} />
            </View>
          </TouchableOpacity>
        )}
      />

      {disputeInView && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Dispute Details</Text>
                <TouchableOpacity onPress={() => setDisputeInView(null)}>
                  <Icons.X size={24} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Flag size={14} color={colors.textMuted} />
                    <Text style={styles.statCardLabel}>Status</Text>
                  </View>
                  <StatusBadge status={disputeInView.status} />
                  <Text style={styles.statCardSub}>Dispute status</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Transactions size={14} color={colors.textMuted} />
                    <Text style={styles.statCardLabel}>Transaction</Text>
                  </View>
                  <Text style={styles.statCardValue}>
                    {disputeInView.transactionId?.slice(0, 8)}...
                  </Text>
                  <Text style={styles.statCardSub}>Transaction ID</Text>
                </View>
                <View style={styles.statCard}>
                  <View style={styles.statCardHeader}>
                    <Icons.Clock size={14} color={colors.textMuted} />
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
                <Icons.ChevronRight size={18} color={colors.onAccent} />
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

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  header: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  hintText: {fontSize: FontSize.xs, color: colors.textMuted, fontStyle: 'italic', marginBottom: Spacing.md, paddingLeft: 4},
  tabs: {marginBottom: Spacing.lg},
  tab: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, minHeight: 32, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: colors.border, marginRight: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',},
  tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  tabText: {fontSize: FontSize.sm, fontWeight: '500', color: colors.textSecondary,
    textAlign: 'center',},
  tabTextActive: {color: colors.textInverse},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  cardHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm, alignItems: 'center'},
  cardTxnRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  txnRef: {fontSize: FontSize.xs, color: colors.textMuted},
  reason: {fontSize: FontSize.md, fontWeight: '500', color: colors.text, marginBottom: Spacing.sm},
  cardMeta: {flexDirection: 'row', gap: Spacing.lg},
  metaItem: {flexDirection: 'row', alignItems: 'center'},
  date: {fontSize: FontSize.xs2, color: colors.textMuted},
  evidence: {fontSize: FontSize.xs2, color: colors.textMuted},
  msgs: {fontSize: FontSize.xs2, color: colors.textMuted},
  viewLinkRow: {flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: Spacing.sm},
  viewLink: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600'},
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: Colors.danger,
    borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, alignItems: 'center'},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500', marginBottom: Spacing.md, lineHeight: 22},
  retryBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.danger, borderRadius: Radius.pill, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm, minHeight: 48,
    justifyContent: 'center',},
  retryBtnText: {color: '#fff', fontWeight: '700', fontSize: FontSize.sm,
    textAlign: 'center',},
  modalOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.scrim, justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.bgSecondary, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    borderWidth: 1, borderColor: colors.border, borderBottomWidth: 0,
    padding: Spacing.xl, paddingBottom: 40, maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  statsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {
    backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.md, padding: Spacing.md, width: '31%',
  },
  statCardHeader: {flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: Spacing.xs},
  statCardLabel: {fontSize: FontSize.xs2, fontWeight: '600', color: colors.textMuted},
  statCardSub: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 2},
  statCardValue: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, fontFamily: 'monospace'},
  statCardDate: {fontSize: FontSize.xs2, fontWeight: '600', color: colors.text},
  modalSectionTitle: {
    fontSize: FontSize.sm, fontWeight: '600', color: colors.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, marginTop: Spacing.md,
  },
  reasonFull: {fontSize: FontSize.md, color: colors.text, lineHeight: 20, marginBottom: Spacing.lg},
  resolutionBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm,
    backgroundColor: Colors.successLight, borderWidth: 1, borderColor: Colors.success,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg,
  },
  resolutionContent: {flex: 1},
  resolutionLabel: {fontSize: FontSize.xs, fontWeight: '600', color: Colors.success, marginBottom: 2},
  resolutionValue: {fontSize: FontSize.md, color: colors.text, fontWeight: '500'},
  evidenceItem: {
    flexDirection: 'row', gap: Spacing.md, alignItems: 'center',
    backgroundColor: colors.bg, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
  },
  evidenceDesc: {fontSize: FontSize.sm, color: colors.text, fontWeight: '500'},
  evidenceMeta: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 2},
  fullDetailBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md,
    marginTop: Spacing.md, marginBottom: Spacing.md,
  },
  fullDetailBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  modalCloseBtn: {
    borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm,
    justifyContent: 'center',},
  modalCloseBtnText: {color: colors.textSecondary, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},
});
