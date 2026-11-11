import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

export interface WeeklyActivityDay {
  label: string;
  count: number;
  isToday: boolean;
}

export default function WeeklyActivityChart({data}: {data: WeeklyActivityDay[]}) {
  const styles = useThemedStyles(makeStyles);
  const total = data.reduce((sum, day) => sum + day.count, 0);
  const max = Math.max(...data.map((day) => day.count), 1);
  const summary = data
    .map((day) => `${day.isToday ? 'today' : day.label}: ${day.count}`)
    .join(', ');

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>7-day activity</Text>
          <Text style={styles.subtitle}>Escrows created per day</Text>
        </View>
        <View style={styles.totalPill}>
          <Text style={styles.totalValue}>{total}</Text>
          <Text style={styles.totalLabel}>total</Text>
        </View>
      </View>

      {total === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No escrows created</Text>
          <Text style={styles.emptyText}>Activity from the last 7 days will appear here.</Text>
        </View>
      ) : (
        <View
          style={styles.plot}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Seven-day escrow activity. ${summary}.`}>
          {data.map((day) => {
            const height = day.count === 0 ? 0 : Math.max(6, Math.round((day.count / max) * 100));
            return (
              <View key={day.label} style={styles.slot}>
                <Text style={styles.value}>{day.count > 0 ? day.count : ''}</Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      {height: `${height}%`},
                      day.isToday && styles.fillToday,
                    ]}
                  />
                </View>
                <Text style={[styles.day, day.isToday && styles.dayToday]}>
                  {day.isToday ? 'Today' : day.label}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  header: {flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md, marginBottom: Spacing.lg},
  title: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text},
  subtitle: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 2},
  totalPill: {minWidth: 54, alignItems: 'center', backgroundColor: Colors.infoLight, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 5},
  totalValue: {fontSize: FontSize.lg, fontWeight: '700', color: Colors.info},
  totalLabel: {fontSize: FontSize.xs2, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4},
  plot: {flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.sm, paddingTop: Spacing.xs},
  slot: {flex: 1, alignItems: 'center'},
  value: {height: 16, fontSize: FontSize.xs2, fontWeight: '600', color: colors.text, marginBottom: 4},
  track: {width: '70%', maxWidth: 26, height: 92, backgroundColor: colors.border, borderRadius: Radius.sm, justifyContent: 'flex-end', overflow: 'hidden'},
  fill: {width: '100%', backgroundColor: Colors.info, borderRadius: Radius.sm},
  fillToday: {backgroundColor: Colors.infoBtn},
  day: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: Spacing.sm},
  dayToday: {color: colors.text, fontWeight: '700'},
  empty: {alignItems: 'center', paddingVertical: Spacing.xl, gap: 4},
  emptyTitle: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text},
  emptyText: {fontSize: FontSize.xs2, color: colors.textMuted, textAlign: 'center'},
});
