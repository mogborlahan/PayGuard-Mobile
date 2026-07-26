import React from 'react';
import {View, StyleSheet, Animated} from 'react-native';
import {Radius, Spacing} from '../theme';

export function SkeletonCard() {
  return (
    <View style={styles.card}>
      <View style={styles.line50} />
      <View style={styles.line75} />
      <View style={styles.line25} />
    </View>
  );
}

export function SkeletonTitle() {
  return <View style={styles.title} />;
}

export default function SkeletonLoader() {
  return (
    <View style={styles.container}>
      <SkeletonTitle />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

const shimmer = {
  backgroundColor: '#0d1117',
  borderRadius: Radius.sm,
  overflow: 'hidden' as const,
};

const styles = StyleSheet.create({
  container: {flex: 1, padding: Spacing.lg},
  title: {...shimmer, height: 22, width: '70%', marginBottom: Spacing.lg},
  card: {
    ...shimmer,
    height: 120,
    marginBottom: Spacing.md,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  line50: {
    height: 14,
    width: '50%',
    backgroundColor: '#1c2333',
    borderRadius: 4,
    marginBottom: 8,
  },
  line75: {
    height: 14,
    width: '75%',
    backgroundColor: '#1c2333',
    borderRadius: 4,
    marginBottom: 8,
  },
  line25: {
    height: 14,
    width: '25%',
    backgroundColor: '#1c2333',
    borderRadius: 4,
  },
});
