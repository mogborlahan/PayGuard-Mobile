import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {useThemedStyles} from '../theme/useThemedStyles';

interface DeadlineTimerProps {
  deliveredAt: string | null | undefined;
  timelineDays?: number;
  createdAt: string | null | undefined;
  status: string;
}

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const MIN_INSPECTION_DAYS = 1; // 24-hour minimum matches backend TransactionAutoReleaseService

function computeRemaining(deadlineMs: number): TimeRemaining {
  const diff = Math.max(0, deadlineMs - Date.now());
  const totalSeconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export default function DeadlineTimer({
  deliveredAt,
  timelineDays,
  createdAt,
  status,
}: DeadlineTimerProps) {
  const [remaining, setRemaining] = useState<TimeRemaining | null>(null);
  const [label, setLabel] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'warning' | 'critical'>('normal');
  const [isExpired, setIsExpired] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    // Determine the deadline based on status
    let deadlineMs: number | null = null;
    let timerLabel = '';

    if (status === 'Delivered' && deliveredAt) {
      const inspectionDays = Math.max(1, timelineDays || 1);
      deadlineMs = new Date(deliveredAt).getTime() + inspectionDays * 86400 * 1000;
      timerLabel = 'Inspection countdown';
    } else if (timelineDays && createdAt) {
      // Overall escrow timeline from creation
      deadlineMs = new Date(createdAt).getTime() + timelineDays * 86400 * 1000;
      timerLabel = 'Timeline';
    }

    if (!deadlineMs) {
      setRemaining(null);
      return;
    }

    let intervalMs = 1000;

    const update = () => {
      const rem = computeRemaining(deadlineMs!);
      setRemaining(rem);
      setLabel(timerLabel);
      setIsExpired(rem.days === 0 && rem.hours === 0 && rem.minutes === 0 && rem.seconds === 0);

      const totalHours = rem.days * 24 + rem.hours;
      if (totalHours < 2) {
        setUrgency('critical');
      } else if (totalHours < 48) {
        setUrgency('warning');
      } else {
        setUrgency('normal');
      }

      // Adaptive cadence: seconds-level precision is only needed near the deadline.
      // ≥ 24h out, a once-a-minute tick is plenty (saves battery + re-renders).
      const next = totalHours >= 24 ? 60000 : 1000;
      if (next !== intervalMs && timerRef.current) {
        clearInterval(timerRef.current);
        intervalMs = next;
        timerRef.current = setInterval(update, intervalMs);
      }
    };

    update();
    timerRef.current = setInterval(update, intervalMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [deliveredAt, timelineDays, createdAt, status]);

  if (!remaining) return null;

  const urgencyColor =
    urgency === 'critical' ? Colors.danger :
    urgency === 'warning' ? Colors.warning :
    colors.textSecondary;

  const urgencyBg =
    urgency === 'critical' ? Colors.dangerLight :
    urgency === 'warning' ? Colors.warningLight :
    colors.bgSecondary;

  const urgencyBorder =
    urgency === 'critical' ? 'rgba(248,113,113,0.25)' :
    urgency === 'warning' ? 'rgba(245,158,11,0.25)' :
    colors.border;

  return (
    <View
      style={[styles.container, {backgroundColor: urgencyBg, borderColor: urgencyBorder}]}
      accessible
      {...(isExpired ? {accessibilityLiveRegion: 'assertive' as const} : {})}
      accessibilityLabel={
        isExpired
          ? `${label || 'Timeline'}: auto-release is pending`
          : `${label || 'Timeline'}: ${remaining.days} days, ${remaining.hours} hours, ${remaining.minutes} minutes, ${remaining.seconds} seconds remaining${urgency === 'critical' ? ', urgent' : urgency === 'warning' ? ', due soon' : ''}`
      }>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        {isExpired ? (
          <View style={styles.expiredBadge}>
            <Text style={styles.expiredText}>Pending</Text>
          </View>
        ) : (
          <Text style={[styles.urgencyBadge, {color: urgencyColor}]}>
            {urgency === 'critical' ? 'Urgent' : urgency === 'warning' ? 'Due Soon' : 'Active'}
          </Text>
        )}
      </View>

      {isExpired ? (
        <Text style={styles.expiredMessage}>
          Inspection countdown elapsed. Funds are eligible for auto-release.
        </Text>
      ) : (
        <View style={styles.timerRow}>
          <TimeBlock value={remaining.days} unit="days" urgency={urgency} />
          <Text style={[styles.separator, {color: urgencyColor}]}>:</Text>
          <TimeBlock value={remaining.hours} unit="hrs" urgency={urgency} />
          <Text style={[styles.separator, {color: urgencyColor}]}>:</Text>
          <TimeBlock value={remaining.minutes} unit="min" urgency={urgency} />
          <Text style={[styles.separator, {color: urgencyColor}]}>:</Text>
          <TimeBlock value={remaining.seconds} unit="sec" urgency={urgency} />
        </View>
      )}

      <Text style={styles.hint}>
        {status === 'Delivered'
          ? 'Funds will be auto-released to the seller after this timer expires'
          : 'Expected completion timeframe for this escrow'}
      </Text>
    </View>
  );
}

function TimeBlock({value, unit, urgency}: {
  value: number;
  unit: string;
  urgency: 'normal' | 'warning' | 'critical';
}) {
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const color =
    urgency === 'critical' ? Colors.danger :
    urgency === 'warning' ? Colors.warning :
    colors.text;

  return (
    <View style={[styles.timeBlock, {borderColor: `${color}22`}]}>
      <Text style={[styles.timeValue, {color}]}>
        {String(value).padStart(2, '0')}
      </Text>
      <Text style={styles.timeUnit}>{unit}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  label: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  urgencyBadge: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  expiredBadge: {
    backgroundColor: Colors.dangerLight,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  expiredText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.danger,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  timeBlock: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 56,
  },
  timeValue: {
    fontSize: FontSize['4xl'],
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  timeUnit: {
    fontSize: FontSize.xs2,
    color: colors.textMuted,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginTop: 1,
  },
  separator: {
    fontSize: FontSize['4xl'],
    fontWeight: '700',
    marginTop: -12,
  },
  hint: {
    fontSize: FontSize.xs2,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  expiredMessage: {
    fontSize: FontSize.sm,
    color: Colors.danger,
    textAlign: 'center',
    marginBottom: Spacing.sm,
    lineHeight: 18,
  },
});
