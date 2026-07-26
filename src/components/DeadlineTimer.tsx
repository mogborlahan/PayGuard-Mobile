import React, {useState, useEffect, useRef} from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Spacing, FontSize, Radius} from '../theme';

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

const AUTO_RELEASE_DAYS = 14; // matches backend TransactionAutoReleaseService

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
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Determine the deadline based on status
    let deadlineMs: number | null = null;
    let timerLabel = '';

    if (status === 'Delivered' && deliveredAt) {
      // Auto-release: 14 days after delivery
      deadlineMs = new Date(deliveredAt).getTime() + AUTO_RELEASE_DAYS * 86400 * 1000;
      timerLabel = 'Auto-release';
    } else if (timelineDays && createdAt) {
      // Overall escrow timeline from creation
      deadlineMs = new Date(createdAt).getTime() + timelineDays * 86400 * 1000;
      timerLabel = 'Timeline';
    }

    if (!deadlineMs) {
      setRemaining(null);
      return;
    }

    const update = () => {
      const rem = computeRemaining(deadlineMs!);
      setRemaining(rem);
      setLabel(timerLabel);

      const totalHours = rem.days * 24 + rem.hours;
      if (totalHours < 2) {
        setUrgency('critical');
      } else if (totalHours < 48) {
        setUrgency('warning');
      } else {
        setUrgency('normal');
      }
    };

    update();
    timerRef.current = setInterval(update, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [deliveredAt, timelineDays, createdAt, status]);

  if (!remaining) return null;

  const isExpired = remaining.days === 0 && remaining.hours === 0 &&
    remaining.minutes === 0 && remaining.seconds === 0;

  const urgencyColor =
    urgency === 'critical' ? Colors.danger :
    urgency === 'warning' ? Colors.warning :
    Colors.light.textSecondary;

  const urgencyBg =
    urgency === 'critical' ? 'rgba(248,113,113,0.1)' :
    urgency === 'warning' ? 'rgba(245,158,11,0.1)' :
    '#0f1525';

  const urgencyBorder =
    urgency === 'critical' ? 'rgba(248,113,113,0.25)' :
    urgency === 'warning' ? 'rgba(245,158,11,0.25)' :
    '#1e2a45';

  return (
    <View style={[styles.container, {backgroundColor: urgencyBg, borderColor: urgencyBorder}]}>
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
          Auto-release is pending. Contact support if this continues.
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
  const color =
    urgency === 'critical' ? Colors.danger :
    urgency === 'warning' ? Colors.warning :
    Colors.light.text;

  return (
    <View style={[styles.timeBlock, {borderColor: `${color}22`}]}>
      <Text style={[styles.timeValue, {color}]}>
        {String(value).padStart(2, '0')}
      </Text>
      <Text style={styles.timeUnit}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
    fontSize: 10,
    fontWeight: '700',
    color: Colors.light.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  urgencyBadge: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  expiredBadge: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  expiredText: {
    fontSize: 10,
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
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 56,
  },
  timeValue: {
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  timeUnit: {
    fontSize: 9,
    color: Colors.light.textMuted,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginTop: 1,
  },
  separator: {
    fontSize: 24,
    fontWeight: '700',
    marginTop: -12,
  },
  hint: {
    fontSize: 11,
    color: Colors.light.textMuted,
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
