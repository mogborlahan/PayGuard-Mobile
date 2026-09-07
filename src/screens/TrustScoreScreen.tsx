import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from 'react-native';
import {trustScoreApi, scoreAppealApi} from '../api/trustScore';
import {parseApiError} from '../api/client';
import {
  TrustScoreSelfViewResponse,
  TrustScoreFactor,
  TrustScoreChange,
} from '../types';
import {useAuth} from '../context/AuthContext';
import {useToast} from '../context/ToastContext';
import {Colors, Spacing, FontSize, Radius} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {useThemedStyles} from '../theme/useThemedStyles';
import type {ThemeTokens} from '../theme';
import {Icons} from '../icons';

// ── Color maps for Standing tiers ──────────────────────────────────────────
const STANDING_COLORS: Record<string, {bg: string; text: string; bar: string}> = {
  Poor: {bg: 'rgba(248,113,113,0.12)', text: '#f87171', bar: '#f87171'},
  Fair: {bg: 'rgba(251,191,36,0.12)', text: '#fbbf24', bar: '#fbbf24'},
  Good: {bg: 'rgba(52,211,153,0.12)', text: '#34d399', bar: '#34d399'},
  Strong: {bg: 'rgba(34,197,94,0.12)', text: '#22c55e', bar: '#22c55e'},
  Excellent: {bg: 'rgba(212,175,55,0.15)', text: '#d4af37', bar: '#d4af37'},
};

const TREND_ICONS: Record<string, string> = {
  Improving: '↑',
  Stable: '→',
  Declining: '↓',
};

const TREND_COLORS: Record<string, string> = {
  Improving: '#22c55e',
  Stable: '#8899b4',
  Declining: '#f87171',
};

// ── Experience Level icon ──────────────────────────────────────────────────
const EXPERIENCE_ICONS: Record<string, string> = {
  New: '●',
  Developing: '◆',
  Experienced: '★',
  Veteran: '♛',
};

// ── Standing tier index (for bar visualization) ────────────────────────────
const TIER_INDEX: Record<string, number> = {
  Poor: 1,
  Fair: 2,
  Good: 3,
  Strong: 4,
  Excellent: 5,
};

// ── Factor icon mapping ────────────────────────────────────────────────────
const FACTOR_ICON: Record<string, string> = {
  KYC: '✓',
  DISPUTE: '!',
  COMPLETION_RATE: '◉',
  VOLUME: '⟡',
  HISTORY: '○',
};

// ── Format date ────────────────────────────────────────────────────────────
function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export default function TrustScoreScreen({navigation}: any) {
  const {logout} = useAuth();
  const toast = useToast();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [data, setData] = useState<TrustScoreSelfViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showAppealModal, setShowAppealModal] = useState(false);
  const [appealText, setAppealText] = useState('');
  const [appealEventId, setAppealEventId] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const mountedRef = useRef(true);

  const loadScore = useCallback(async () => {
    try {
      setError(null);
      setSessionExpired(false);
      const result = await trustScoreApi.getMyTrustScore();
      if (mountedRef.current) {
        setData(result);
      }
    } catch (e: any) {
      if (mountedRef.current) {
        const parsed = parseApiError(e);
        if (parsed.status === 401) {
          setSessionExpired(true);
          setError('Your session has expired. Please sign in again.');
        } else {
          setSessionExpired(false);
          setError(parsed.message || 'Failed to load trust score');
        }
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        await loadScore();
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [loadScore]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadScore();
    setRefreshing(false);
  }, [loadScore]);

  const handleAppeal = async () => {
    if (!appealText.trim()) {
      toast.show('Enter an appeal reason', 'warning');
      return;
    }
    setSubmittingAppeal(true);
    try {
      await scoreAppealApi.appeal(appealEventId, appealText);
      toast.show('Appeal submitted. An admin will review it.', 'success');
      setShowAppealModal(false);
      setAppealText('');
      loadScore(); // refresh so the change no longer shows as appealable
    } catch {
      toast.show('Failed to submit appeal', 'error');
    } finally {
      if (mountedRef.current) setSubmittingAppeal(false);
    }
  };

  // ── Loading state ────────────────────────────────────────────────────────
  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={Colors.accent} />
        <Text style={styles.loadingText}>Loading trust score...</Text>
      </View>
    );
  }

  // ── Error state ──────────────────────────────────────────────────────────
  if (error || !data) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorIcon}>{sessionExpired ? '🔒' : '!'}</Text>
        <Text style={styles.errorTitle}>{sessionExpired ? 'Session Expired' : 'Unable to Load'}</Text>
        <Text style={styles.errorText}>{error || 'No data available'}</Text>
        {sessionExpired ? (
          <TouchableOpacity style={styles.retryBtn} onPress={async () => {
            setLoggingOut(true);
            await logout();
            if (mountedRef.current) setLoggingOut(false);
          }} disabled={loggingOut}
            accessibilityRole="button" accessibilityLabel="Sign in again"
            accessibilityState={{disabled: loggingOut, busy: loggingOut}}>
            {loggingOut ? (
              <ActivityIndicator color={colors.onAccent} size="small"
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            ) : (
              <Text style={styles.retryBtnText}>Sign In Again</Text>
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.retryBtn} onPress={loadScore}
            accessibilityRole="button" accessibilityLabel="Try loading trust score again">
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  const standingColor = STANDING_COLORS[data.standingTier] || STANDING_COLORS.Good;
  const tierValue = TIER_INDEX[data.standingTier] || 3;
  const trendColor = TREND_COLORS[data.trend] || '#8899b4';
  const trendIcon = TREND_ICONS[data.trend] || '→';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={Colors.accent}
        />
      }>
      {/* Header */}
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        accessibilityRole="button" accessibilityLabel="Go back">
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>

      <Text style={styles.pageTitle}>Trust Profile</Text>

      {/* ── Two-Axis Cards ───────────────────────────────────────────── */}
      <View style={styles.axisRow}>
        {/* Experience Level (Axis 1) */}
        <View style={[styles.axisCard, styles.experienceCard]}>
          <Text style={styles.axisLabel}>EXPERIENCE</Text>
          <View style={styles.axisValueRow}>
            <Text style={styles.experienceIcon}>
              {EXPERIENCE_ICONS[data.experienceLevel] || '●'}
            </Text>
            <Text style={styles.axisValueText}>{data.experienceLevel}</Text>
          </View>
          <Text style={styles.axisSubtext}>{data.experienceLabel}</Text>
          <View style={styles.axisMeta}>
            <Text style={styles.axisMetaText}>
              {data.totalCompletedTransactions} completed
            </Text>
          </View>
          {/* Info pill */}
          <View style={styles.axisInfoPill}>
            <Text style={styles.axisInfoPillText}>
              Based on lifetime transactions — never decreases
            </Text>
          </View>
        </View>

        {/* Standing Tier (Axis 2) */}
        <View style={[styles.axisCard, {backgroundColor: standingColor.bg}]}>
          <Text style={styles.axisLabel}>STANDING</Text>
          <View style={styles.axisValueRow}>
            <Text style={[styles.axisValueText, {color: standingColor.text}]}>
              {data.standingTier}
            </Text>
            <Text style={[styles.trendBadge, {color: trendColor}]}>
              {trendIcon}
            </Text>
          </View>
          <Text style={[styles.axisSubtext, {color: standingColor.text}]}>
            {data.standingLabel}
          </Text>
          {/* Tier bar visualization */}
          <View style={styles.tierBarContainer}>
            {[1, 2, 3, 4, 5].map(i => (
              <View
                key={i}
                style={[
                  styles.tierBar,
                  {
                    backgroundColor:
                      i <= tierValue ? standingColor.bar : 'rgba(255,255,255,0.08)',
                  },
                ]}
              />
            ))}
          </View>
          <View style={styles.tierLabels}>
            <Text style={styles.tierLabelText}>Poor</Text>
            <Text style={styles.tierLabelText}>Excellent</Text>
          </View>
        </View>
      </View>

      {/* Trend detail */}
      <View style={styles.trendCard}>
        <Text style={styles.trendLabel}>Trend</Text>
        <View style={styles.trendRow}>
          <Text style={[styles.trendValue, {color: trendColor}]}>
            {trendIcon} {data.trend}
          </Text>
        </View>
        <Text style={styles.trendDesc}>
          {data.trend === 'Improving'
            ? 'Your recent activity is positively impacting your standing'
            : data.trend === 'Declining'
              ? 'Recent activity is negatively impacting your standing'
              : 'Your standing has remained steady'}
        </Text>
      </View>

      {/* ── Factors ──────────────────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Contributing Factors</Text>
      {data.factors.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            Not enough data to show factors yet.
          </Text>
        </View>
      ) : (
        data.factors.map((factor: TrustScoreFactor, i: number) => (
          <View key={i} style={styles.factorCard}>
            <View style={styles.factorLeft}>
              <View
                style={[
                  styles.factorIconWrap,
                  {
                    backgroundColor:
                      factor.direction === 'POSITIVE'
                        ? 'rgba(34,197,94,0.12)'
                        : factor.direction === 'NEGATIVE'
                          ? 'rgba(248,113,113,0.12)'
                          : 'rgba(136,153,180,0.12)',
                  },
                ]}>
                <Text
                  style={[
                    styles.factorIcon,
                    {
                      color:
                        factor.direction === 'POSITIVE'
                          ? '#22c55e'
                          : factor.direction === 'NEGATIVE'
                            ? '#f87171'
                            : '#8899b4',
                    },
                  ]}>
                  {FACTOR_ICON[factor.type] || '○'}
                </Text>
              </View>
              <View style={styles.factorInfo}>
                <Text style={styles.factorType}>{factor.type}</Text>
                <Text style={styles.factorLabel}>{factor.label}</Text>
              </View>
            </View>
            <View
              style={[
                styles.factorDirectionBadge,
                {
                  backgroundColor:
                    factor.direction === 'POSITIVE'
                      ? 'rgba(34,197,94,0.12)'
                      : factor.direction === 'NEGATIVE'
                        ? 'rgba(248,113,113,0.12)'
                        : 'rgba(136,153,180,0.12)',
                },
              ]}>
              <Text
                style={[
                  styles.factorDirectionText,
                  {
                    color:
                      factor.direction === 'POSITIVE'
                        ? '#22c55e'
                        : factor.direction === 'NEGATIVE'
                          ? '#f87171'
                          : '#8899b4',
                  },
                ]}>
                {factor.direction === 'POSITIVE'
                  ? '+'
                  : factor.direction === 'NEGATIVE'
                    ? '−'
                    : '•'}
              </Text>
            </View>
          </View>
        ))
      )}

      {/* ── Recent Changes ───────────────────────────────────────────── */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Recent Changes</Text>
        {data.appealAvailable && (
          <View style={styles.appealBadge}>
            <Text style={styles.appealBadgeText}>Appeal Available</Text>
          </View>
        )}
      </View>

      {data.recentChanges.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            No recent changes to your trust score.
          </Text>
        </View>
      ) : (
        data.recentChanges.map((change: TrustScoreChange, i: number) => (
          <View key={i} style={styles.changeCard}>
            <View style={styles.changeTimeline}>
              <View
                style={[
                  styles.changeDot,
                  {
                    backgroundColor:
                      change.direction === 'UP' ? '#22c55e' : '#f87171',
                  },
                ]}
              />
              {i < data.recentChanges.length - 1 && (
                <View style={styles.changeLine} />
              )}
            </View>
            <View style={styles.changeContent}>
              <View style={styles.changeHeader}>
                <Text style={styles.changeDate}>
                  {formatDate(change.date)}
                </Text>
                <Text
                  style={[
                    styles.changeDirection,
                    {
                      color:
                        change.direction === 'UP' ? '#22c55e' : '#f87171',
                    },
                  ]}>
                  {change.direction === 'UP' ? '+ Positive' : '− Negative'}
                </Text>
              </View>
              <Text style={styles.changeLabel}>{change.label}</Text>
              {change.appealable && (
                <TouchableOpacity
                  style={styles.appealBtn}
                  hitSlop={{top: 4, bottom: 4, left: 4, right: 4}}
                  onPress={() => {
                    setAppealEventId(change.eventId);
                    setShowAppealModal(true);
                  }}
                  accessibilityRole="button" accessibilityLabel={`Appeal change: ${change.label}`}>
                  <Text style={styles.appealBtnText}>Appeal this</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))
      )}

      {/* ── Info Footer ──────────────────────────────────────────────── */}
      <View style={styles.footerCard}>
        <Text style={styles.footerTitle}>How Trust Scoring Works</Text>
        <Text style={styles.footerText}>
          Your Trust Profile has two independent axes:{'\n'}{'\n'}
          <Text style={styles.footerBold}>Experience</Text> is based on your
          lifetime completed transactions and never decreases.{'\n'}{'\n'}
          <Text style={styles.footerBold}>Standing</Text> reflects your recent
          behavior — dispute outcomes, completion rate, and identity
          verification. It can go up or down.
        </Text>
      </View>

      {/* ── Score Appeal Modal ──────────────────────────────────────── */}
      <Modal
        visible={showAppealModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAppealModal(false)}
        accessibilityViewIsModal>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowAppealModal(false)}
          accessibilityRole="button" accessibilityLabel="Close appeal">
          <View style={styles.modalContent} accessible={false}>
            <Text style={styles.modalTitle}>Appeal Score Change</Text>
            <Text style={styles.modalDesc}>
              Provide a reason for appealing this score change. An admin will
              review your request.
            </Text>
            <TextInput
              style={styles.input}
              value={appealText}
              onChangeText={setAppealText}
              placeholder="Explain why you believe this score change was incorrect..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              accessibilityLabel="Appeal reason"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowAppealModal(false)}
                accessibilityRole="button" accessibilityLabel="Cancel appeal">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalDoneBtn}
                onPress={handleAppeal}
                disabled={submittingAppeal}
                accessibilityRole="button" accessibilityLabel="Submit appeal"
                accessibilityState={{disabled: submittingAppeal, busy: submittingAppeal}}>
                {submittingAppeal ? (
                  <ActivityIndicator color={colors.onAccent} size="small"
                    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                ) : (
                  <Text style={styles.modalDoneText}>Submit Appeal</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────
const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  centerContainer: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing['3xl'],
  },
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.sm},
  pageTitle: {
    fontSize: FontSize['5xl'],
    fontWeight: '700',
    color: colors.text,
    marginBottom: Spacing.xl,
    letterSpacing: -0.5,
  },

  // Loading
  loadingText: {
    color: colors.textSecondary,
    fontSize: FontSize.md,
    marginTop: Spacing.md,
  },

  // Error
  errorIcon: {
    fontSize: FontSize['7xl'],
    color: Colors.danger,
    marginBottom: Spacing.md,
    fontWeight: '700',
  },
  errorTitle: {
    fontSize: FontSize['2xl'],
    fontWeight: '700',
    color: colors.text,
    marginBottom: Spacing.sm,
  },
  errorText: {
    fontSize: FontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  retryBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing['3xl'],
    paddingVertical: Spacing.md,
    borderRadius: Radius.pill,
  
    justifyContent: 'center',
    alignItems: 'center',},
  retryBtnText: {
    color: colors.onAccent,
    fontWeight: '700',
    fontSize: FontSize.md,
  
    textAlign: 'center',},

  // ── Two-Axis Cards ─────────────────────────────────────────────────
  axisRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  axisCard: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
  },
  experienceCard: {
    borderColor: 'rgba(96,165,250,0.2)',
  },
  axisLabel: {
    fontSize: FontSize.xs2,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1.5,
    marginBottom: Spacing.sm,
  },
  axisValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  experienceIcon: {
    fontSize: 22,
    color: '#60a5fa',
    marginRight: Spacing.sm,
  },
  axisValueText: {
    fontSize: FontSize['3xl'],
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },
  axisSubtext: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    fontWeight: '500',
    marginBottom: Spacing.sm,
  },
  axisMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  axisMetaText: {
    fontSize: FontSize.xs2,
    color: colors.textMuted,
    fontWeight: '500',
  },
  axisInfoPill: {
    marginTop: Spacing.sm,
    backgroundColor: 'rgba(96,165,250,0.08)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  axisInfoPillText: {
    fontSize: FontSize.xs2,
    color: 'rgba(96,165,250,0.7)',
    textAlign: 'center',
  },

  // Tier bar
  tierBarContainer: {
    flexDirection: 'row',
    gap: 4,
    marginTop: Spacing.sm,
  },
  tierBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  tierLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  tierLabelText: {
    fontSize: FontSize.xs2,
    color: colors.textMuted,
  },

  // Trend badge
  trendBadge: {
    fontSize: FontSize['2xl'],
    fontWeight: '700',
  },

  // ── Trend Card ──────────────────────────────────────────────────────
  trendCard: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  trendLabel: {
    fontSize: FontSize.xs2,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: Spacing.xs,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  trendValue: {
    fontSize: FontSize['2xl'],
    fontWeight: '700',
  },
  trendDesc: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },

  // ── Section ─────────────────────────────────────────────────────────
  sectionTitle: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: colors.text,
    marginBottom: Spacing.md,
    marginTop: Spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
    marginBottom: Spacing.md,
  },

  // ── Factors ─────────────────────────────────────────────────────────
  factorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  factorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: Spacing.md,
  },
  factorIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  factorIcon: {
    fontSize: FontSize.xl,
    fontWeight: '700',
  },
  factorInfo: {
    flex: 1,
  },
  factorType: {
    fontSize: FontSize.xs2,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  factorLabel: {
    fontSize: FontSize.sm,
    color: colors.text,
    fontWeight: '500',
  },
  factorDirectionBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: Spacing.sm,
  },
  factorDirectionText: {
    fontSize: FontSize.xl,
    fontWeight: '700',
  },

  // ── Appeal badge ────────────────────────────────────────────────────
  appealBadge: {
    backgroundColor: 'rgba(96,165,250,0.12)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  appealBadgeText: {
    fontSize: FontSize.xs2,
    fontWeight: '600',
    color: '#60a5fa',
  },

  // ── Changes timeline ────────────────────────────────────────────────
  changeCard: {
    flexDirection: 'row',
    marginBottom: Spacing.xs,
  },
  changeTimeline: {
    width: 24,
    alignItems: 'center',
  },
  changeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 6,
  },
  changeLine: {
    width: 2,
    flex: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  changeContent: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginLeft: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  changeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  changeDate: {
    fontSize: FontSize.xs2,
    color: colors.textMuted,
    fontWeight: '500',
  },
  changeDirection: {
    fontSize: FontSize.xs2,
    fontWeight: '700',
  },
  changeLabel: {
    fontSize: FontSize.sm,
    color: colors.text,
    lineHeight: 18,
  },
  appealBtn: {
    marginTop: Spacing.sm,
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: 'rgba(96,165,250,0.1)',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 4,
  
    alignItems: 'center',},
  appealBtnText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: '#60a5fa',
  
    textAlign: 'center',},

  // ── Appeal modal ────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: colors.text,
    marginBottom: Spacing.md,
  },
  modalDesc: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    marginBottom: Spacing.lg,
    lineHeight: 20,
  },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    color: colors.text,
    fontSize: FontSize.md,
    minHeight: 100,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: colors.bgSecondary,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    alignItems: 'center',
  },
  modalCancelText: {
    color: colors.textSecondary,
    fontWeight: '600',
  },
  modalDoneBtn: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: Colors.accent,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    alignItems: 'center',
  },
  modalDoneText: {
    color: colors.onAccent,
    fontWeight: '700',
  
    textAlign: 'center',},

  // ── Empty / placeholder ─────────────────────────────────────────────
  emptyCard: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
    padding: Spacing['2xl'],
    alignItems: 'center',
  },
  emptyText: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  // ── Footer ──────────────────────────────────────────────────────────
  footerCard: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginTop: Spacing.xl,
    marginBottom: Spacing['3xl'],
  },
  footerTitle: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: colors.text,
    marginBottom: Spacing.sm,
  },
  footerText: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  footerBold: {
    fontWeight: '700',
    color: colors.text,
  },
});
