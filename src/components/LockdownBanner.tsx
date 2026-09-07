/**
 * Lockdown Banner Component
 *
 * Displays a prominent banner when the PayGuard system is in lockdown mode.
 * Subscribes to the global lockdown status from the API client.
 *
 * Lockdown is activated when the backend returns 503 errors with
 * specific error codes (SERVICE_UNAVAILABLE, LOCKDOWN) indicating
 * that the system (or parts of it) have been frozen by an admin.
 *
 * Usage:
 *   <LockdownBanner />
 *
 * Place at the top of screen containers or in the app root layout
 * to show a persistent banner during lockdown events.
 */

import React, {useState, useEffect, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
} from 'react-native';
import {globalLockdownStatus, onLockdownChange, LockdownStatus} from '../api/client';
import {Colors, FontSize, Shadow} from '../theme';

const LockdownBanner: React.FC = () => {
  const [status, setStatus] = useState<LockdownStatus>(globalLockdownStatus);
  const [expanded, setExpanded] = useState(false);
  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const unsubscribe = onLockdownChange((s) => {
      setStatus(s);
      if (s.active) {
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();
      } else {
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }).start();
      }
    });
    return unsubscribe;
  }, [fadeAnim]);

  const handleDismiss = useCallback(() => {
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      setStatus({active: false, aspects: []});
    });
  }, [fadeAnim]);

  if (!status.active) return null;

  return (
    <Animated.View style={[styles.container, {opacity: fadeAnim}]} accessibilityLiveRegion="polite">
      <TouchableOpacity
        style={styles.banner}
        activeOpacity={0.9}
        onPress={() => setExpanded(!expanded)}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Collapse lockdown details' : 'Expand lockdown details'}
        accessibilityState={{expanded}}>
        <View style={styles.bannerContent}>
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>🔒</Text>
          </View>
        <View style={styles.textContainer}>
          <Text style={styles.title}>System Lockdown Active</Text>
          <Text style={styles.subtitle} numberOfLines={expanded ? undefined : 1}>
            {status.message || 'Some system features may be temporarily unavailable'}
          </Text>
          {expanded && status.aspects.length > 0 && (
            <View style={styles.aspectsList}>
              <Text style={styles.aspectsTitle}>Affected aspects:</Text>
              {status.aspects.map((a, i) => (
                <Text key={i} style={styles.aspectItem}>• {a}</Text>
              ))}
            </View>
          )}
        </View>
        <TouchableOpacity
          style={styles.dismissBtn}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss lockdown banner">
          <View style={styles.dismissCircle}>
            <Text style={styles.dismissText}>✕</Text>
          </View>
        </TouchableOpacity>
        </View>
        <Text style={styles.tapHint}>
          {expanded ? 'Tap to collapse' : 'Tap for details'}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    elevation: 10,
  },
  banner: {
    backgroundColor: Colors.escrow,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    ...Shadow.md,
  },
  bannerContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  icon: {
    fontSize: FontSize.xl,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  subtitle: {
    fontSize: FontSize.xs,
    color: 'rgba(255,255,255,0.85)',
    lineHeight: 16,
  },
  aspectsList: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  aspectsTitle: {
    fontSize: FontSize.xs2,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 4,
  },
  aspectItem: {
    fontSize: FontSize.xs2,
    color: '#FFFFFF',
    marginBottom: 2,
  },
  dismissBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissText: {
    color: '#FFFFFF',
    fontSize: FontSize.md,
    fontWeight: '700',
  },
  tapHint: {
    fontSize: FontSize.xs2,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    marginTop: 6,
  },
});

export default LockdownBanner;
