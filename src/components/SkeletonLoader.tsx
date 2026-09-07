import React from 'react';
import {View, StyleSheet} from 'react-native';
import {Radius, Spacing, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

export function SkeletonCard() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.line50} />
      <View style={styles.line75} />
      <View style={styles.line25} />
    </View>
  );
}

export function SkeletonTitle() {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.title} />;
}

export default function SkeletonLoader() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={styles.container}
      accessible
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      importantForAccessibility="yes">
      <SkeletonTitle />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => {
  const block = {
    backgroundColor: colors.skeleton,
    borderRadius: Radius.sm,
    overflow: 'hidden' as const,
  };
  return StyleSheet.create({
    container: {flex: 1, padding: Spacing.lg},
    title: {...block, height: 22, width: '70%', marginBottom: Spacing.lg},
    card: {
      backgroundColor: colors.bgSecondary,
      height: 120,
      marginBottom: Spacing.md,
      borderRadius: Radius.xl,
      padding: Spacing.lg,
      justifyContent: 'center',
    },
    line50: {
      height: 14,
      width: '50%',
      backgroundColor: colors.skeleton,
      borderRadius: 4,
      marginBottom: 8,
    },
    line75: {
      height: 14,
      width: '75%',
      backgroundColor: colors.skeleton,
      borderRadius: 4,
      marginBottom: 8,
    },
    line25: {
      height: 14,
      width: '25%',
      backgroundColor: colors.skeleton,
      borderRadius: 4,
    },
  });
};
