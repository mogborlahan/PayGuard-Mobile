import React, {useEffect, useRef, useState} from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity, ActivityIndicator, ScrollView,
} from 'react-native';
import {escrowApi} from '../api/escrow';
import {TransactionDetail, TransactionEvent} from '../types';
import {Icons} from '../icons';
import StatusBadge from './StatusBadge';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {useThemedStyles} from '../theme/useThemedStyles';

const stageDefs = [
  {key: 'Created', label: 'Created'},
  {key: 'AwaitingFunding', label: 'Awaiting Funding'},
  {key: 'Funded', label: 'Funded'},
  {key: 'InProgress', label: 'Dispatched'},
  {key: 'Delivered', label: 'Delivered'},
  {key: 'Released', label: 'Released'},
];
const statusOrder = ['Created', 'AwaitingFunding', 'Funded', 'InProgress', 'Delivered', 'Released'];

function getStageDesc(key: string, isCompleted: boolean, isActive: boolean): string {
  if (isActive) {
    const activeTexts: Record<string, string> = {
      'Created': 'Transaction created, awaiting buyer funding',
      'AwaitingFunding': 'Buyer needs to deposit funds into escrow',
      'Funded': 'Funds secured! Seller should dispatch the item',
      'InProgress': 'Item dispatched. Buyer should confirm delivery',
      'Delivered': 'Delivery confirmed! Seller can release funds',
      'Released': 'Transaction complete',
    };
    return activeTexts[key] || '';
  }
  if (isCompleted) {
    const completedTexts: Record<string, string> = {
      'Created': 'Escrow created',
      'AwaitingFunding': 'Funded',
      'Funded': 'Funds secured',
      'InProgress': 'Dispatched',
      'Delivered': 'Confirmed',
      'Released': 'Complete',
    };
    return completedTexts[key] || '';
  }
  return '';
}

function fmtDateTime(d?: string): string | null {
  if (!d) return null;
  try {
    return new Date(d).toLocaleString();
  } catch {
    return null;
  }
}

interface Props {
  visible: boolean;
  transactionId: string;
  onClose: () => void;
}

/**
 * Reusable transaction status + timeline modal — mirrors the timeline rendered
 * in the web app's transaction detail view. Used by both parties (buyer/seller).
 */
export default function TransactionTimelineModal({visible, transactionId, onClose}: Props) {
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const mountedRef = useRef(true);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!visible || !transactionId) return;
    setLoading(true);
    setError('');
    setDetail(null);
    (async () => {
      try {
        const data = await escrowApi.getDetail(transactionId);
        if (mountedRef.current) setDetail(data);
      } catch (e: any) {
        if (mountedRef.current) setError(e?.response?.data?.error || e?.message || 'Failed to load transaction');
      }
      if (mountedRef.current) setLoading(false);
    })();
  }, [visible, transactionId]);

  const getEventTime = (key: string, txn: TransactionDetail): string | null => {
    if (key === 'Created' && txn.createdAt) return fmtDateTime(txn.createdAt);
    if (key === 'Funded' && txn.fundedAt) return fmtDateTime(txn.fundedAt);
    if (key === 'InProgress' && (txn as any).inProgressAt) return fmtDateTime((txn as any).inProgressAt);
    if (key === 'Delivered' && txn.deliveredAt) return fmtDateTime(txn.deliveredAt);
    if (key === 'Released' && txn.releasedAt) return fmtDateTime(txn.releasedAt);
    if (txn.events) {
      const evt = txn.events.find((e: TransactionEvent) => e.toStatus === key);
      if (evt) return fmtDateTime(evt.createdAt);
    }
    return null;
  };

  const renderTimeline = (txn: TransactionDetail) => {
    // Refunded transactions may surface in an internal payout state; the headline
    // displayStatus still reads "Refunded" and must drive the terminal timeline state.
    // Once cancelled/refunded the flow is over — the terminal marker is GRAY and
    // inert (red is reserved for an actually disputed transaction).
    const effStatus = txn.displayStatus || txn.status;
    const currentIdx = statusOrder.indexOf(effStatus);
    const isTerminal = effStatus === 'Cancelled' || effStatus === 'Refunded' || effStatus === 'Disputed';
    const terminalColor = effStatus === 'Disputed' ? Colors.danger : colors.textMuted;

    return (
      <View style={styles.timelineWrap}>
        <View style={styles.timelineRail} />
        {stageDefs.map((s, i) => {
          const isCompleted = i < currentIdx;
          const isActive = i === currentIdx && currentIdx >= 0 && !isTerminal;
          if (isTerminal && i > currentIdx) return null;

          const dotColor = isCompleted ? Colors.success : isActive ? Colors.warning : colors.textMuted;
          const dotBg = isCompleted ? Colors.success : isActive ? Colors.warning : colors.surface;
          const titleColor = isCompleted ? Colors.success : isActive ? Colors.warning : colors.textMuted;
          const dotSize = isActive ? 14 : 12;
          const eventTime = getEventTime(s.key, txn);

          return (
            <View key={s.key} style={styles.stageRow}>
              <View style={[styles.stageDot, {
                width: dotSize, height: dotSize, borderRadius: dotSize / 2,
                backgroundColor: dotBg, borderColor: dotColor,
                ...(isActive ? styles.stageDotActive : {}),
              }]}>
                {isCompleted ? <View style={styles.stageDotInner} /> : null}
              </View>
              <View style={styles.stageBody}>
                <Text style={[styles.stageTitle, {color: titleColor}]}>{s.label}</Text>
                {eventTime ? <Text style={styles.stageTime}>{eventTime}</Text> : null}
                {getStageDesc(s.key, isCompleted, isActive) ? (
                  <Text style={styles.stageDesc}>{getStageDesc(s.key, isCompleted, isActive)}</Text>
                ) : null}
              </View>
            </View>
          );
        })}

        {isTerminal ? (
          <View style={styles.stageRow}>
            <View style={[styles.stageDot, styles.terminalDot, {backgroundColor: terminalColor, borderColor: terminalColor}]}>
              <View style={styles.terminalDotInner} />
            </View>
            <View style={styles.stageBody}>
              <Text style={[styles.stageTitle, {color: terminalColor}]}>
                {effStatus === 'Disputed' ? 'Disputed' : effStatus}
              </Text>
              <Text style={styles.stageDesc}>
                {effStatus === 'Disputed' ? 'A dispute has been opened' : 'Transaction ' + effStatus.toLowerCase()}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} accessibilityViewIsModal>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}
          accessibilityRole="button" accessibilityLabel="Close timeline" />
        <View style={styles.sheet} importantForAccessibility="auto">
          <View style={styles.header}>
            <Text style={styles.title}>Transaction Status & Timeline</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeX}
              accessibilityRole="button" accessibilityLabel="Close timeline">
              <Icons.X size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.centerBox} accessible accessibilityRole="progressbar"
              accessibilityLabel="Loading transaction" accessibilityLiveRegion="polite">
              <ActivityIndicator color={Colors.accent} size="large"
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={styles.hint}>Loading transaction…</Text>
            </View>
          ) : error ? (
            <View style={styles.centerBox}>
              <Icons.AlertTriangle size={28} color={Colors.danger} />
              <Text style={[styles.hint, {color: Colors.danger}]}>{error}</Text>
            </View>
          ) : detail ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.summaryRow}>
                <Text style={styles.reference} numberOfLines={1}>{detail.reference}</Text>
                <StatusBadge status={detail.displayStatus || detail.status} />
              </View>
              <Text style={styles.amount}>
                {detail.amount.toLocaleString()} <Text style={styles.currency}>{detail.currency}</Text>
              </Text>
              {detail.description ? (
                <Text style={styles.desc} numberOfLines={2}>{detail.description}</Text>
              ) : null}
              <View style={styles.divider} />
              {renderTimeline(detail)}
            </ScrollView>
          ) : null}

          <TouchableOpacity style={styles.closeBtn} onPress={onClose}
            accessibilityRole="button" accessibilityLabel="Close timeline">
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  overlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end'},
  backdrop: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0},
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xl,
    maxHeight: '85%',
  },
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg},
  closeX: {width: 44, height: 44, justifyContent: 'center', alignItems: 'center'},
  title: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text, flex: 1, paddingRight: Spacing.md},
  centerBox: {alignItems: 'center', paddingVertical: Spacing['2xl'], gap: Spacing.md},
  hint: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: Spacing.sm},
  summaryRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs},
  reference: {fontSize: FontSize.xs, color: colors.textMuted, flexShrink: 1},
  amount: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text},
  currency: {fontSize: FontSize.md, fontWeight: '600', color: colors.textMuted},
  desc: {fontSize: FontSize.sm, color: colors.textSecondary, marginTop: Spacing.xs},
  divider: {height: 1, backgroundColor: colors.border, marginVertical: Spacing.lg},

  timelineWrap: {position: 'relative', paddingLeft: 28},
  timelineRail: {
    position: 'absolute', left: 11, top: 10, bottom: 10, width: 2,
    backgroundColor: colors.border, borderRadius: 1,
  },
  stageRow: {paddingBottom: 20, position: 'relative'},
  stageDot: {
    position: 'absolute', left: -22, top: 3,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
  stageDotActive: {shadowColor: Colors.warning, shadowOffset: {width: 0, height: 0}, shadowOpacity: 0.5, shadowRadius: 6, elevation: 6},
  stageDotInner: {width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff'},
  terminalDot: {
    left: -22, top: 3, width: 12, height: 12, borderRadius: 6,
    backgroundColor: Colors.danger, borderWidth: 2, borderColor: Colors.danger,
  },
  terminalDotInner: {width: 6, height: 2, backgroundColor: '#fff', borderRadius: 1},
  stageBody: {paddingLeft: 4},
  stageTitle: {fontSize: FontSize.md, fontWeight: '600'},
  stageTime: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 1},
  stageDesc: {fontSize: FontSize.xs, color: colors.textMuted, lineHeight: 16, marginTop: 2},
  closeBtn: {
    backgroundColor: colors.bgSecondary, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm,
    justifyContent: 'center',
  },
  closeBtnText: {color: colors.textSecondary, fontWeight: '600', fontSize: FontSize.md, textAlign: 'center'},
});
