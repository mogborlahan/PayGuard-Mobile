import React from 'react';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import {Colors, FontSize, Spacing, Radius} from '../theme';
import {useConnectivity} from '../hooks/useConnectivity';

/**
 * Banner that automatically monitors connectivity and shows a warning
 * when offline. Re-renders in real-time via the useConnectivity hook.
 */
export function ConnectivityBanner() {
  const isConnected = useConnectivity();

  if (isConnected) return null;

  return (
    <View style={styles.container} accessible accessibilityLiveRegion="polite">
      <Text style={styles.icon}></Text>
      <Text style={styles.text}>You are offline. Some features may be unavailable.</Text>
    </View>
  );
}

/**
 * Parameter-driven offline banner with retry callback.
 * Use when you need manual control over offline state.
 */
export function OfflineBanner({
  offline,
  onRetry,
}: {
  offline: boolean;
  onRetry?: () => void;
}) {
  if (!offline) return null;

  return (
    <View style={styles.container} accessible accessibilityLiveRegion="polite">
      <Text style={styles.icon}></Text>
      <Text style={styles.text}>You are offline. Some features may be unavailable.</Text>
      {onRetry && (
        <TouchableOpacity style={styles.retryBtn} onPress={onRetry} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel="Retry connection">
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(210,153,34,0.15)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(210,153,34,0.3)',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  icon: {fontSize: FontSize.md},
  text: {flex: 1, fontSize: FontSize.sm, color: Colors.warning, fontWeight: '500'},
  retryBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    minHeight: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.warning,
    justifyContent: 'center',
    alignItems: 'center'},
  retryText: {fontSize: FontSize.xs, color: Colors.warning, fontWeight: '600', textAlign: 'center'},
});
