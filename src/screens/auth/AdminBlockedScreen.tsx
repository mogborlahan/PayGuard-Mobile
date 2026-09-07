import React, {useState} from 'react';
import {View, Text, StyleSheet, TouchableOpacity, ActivityIndicator} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';

export default function AdminBlockedScreen() {
  const {user, logout} = useAuth();
  const styles = useThemedStyles(makeStyles);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {/* Icon */}
        <View style={styles.iconContainer}>
          <Text style={styles.icon}></Text>
        </View>

        {/* Title */}
        <Text style={styles.title}>Admin Access Only</Text>
        <Text style={styles.subtitle}>
          This app is for buyers and sellers only. Admin accounts cannot access
          the user mobile application.
        </Text>

        {/* User info */}
        <View style={styles.infoCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {user?.firstName?.[0]}{user?.lastName?.[0]}
            </Text>
          </View>
          <View style={styles.infoText}>
            <Text style={styles.infoName}>{user?.firstName} {user?.lastName}</Text>
            <Text style={styles.infoEmail}>{user?.email}</Text>
            <Text style={styles.infoRole}>
              {user?.roles?.join(', ') || 'Admin'}
            </Text>
          </View>
        </View>

        {/* Admin Portal Note */}
        <View style={styles.portalBtn}>
          <Text style={styles.portalBtnTitle}>Admin Web Portal</Text>
          <Text style={styles.portalBtnUrl}>Available on desktop browsers</Text>
        </View>

        <Text style={styles.orText}> or </Text>

        {/* Sign Out */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} disabled={loggingOut}
          accessibilityRole="button" accessibilityLabel="Sign out"
          accessibilityState={{disabled: loggingOut, busy: loggingOut}}>
          {loggingOut ? (
            <ActivityIndicator color={Colors.danger} size="small"
              accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          ) : (
            <Text style={styles.logoutText}>Sign Out</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  content: {
    padding: Spacing['2xl'],
    alignItems: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(248,81,73,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  icon: {
    fontSize: FontSize['7xl'],
  },
  title: {
    fontSize: FontSize['4xl'],
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing['3xl'],
    paddingHorizontal: Spacing.lg,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    width: '100%',
    marginBottom: Spacing.xl,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  avatarText: {
    color: colors.onAccent,
    fontWeight: '700',
    fontSize: FontSize.xl,
  },
  infoText: {
    flex: 1,
  },
  infoName: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: colors.text,
  },
  infoEmail: {
    fontSize: FontSize.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  infoRole: {
    fontSize: FontSize.xs,
    color: Colors.accent,
    fontWeight: '600',
    marginTop: 2,
    textTransform: 'uppercase',
  },
  portalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderWidth: 1.5,
    borderColor: Colors.accent,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    width: '100%',
    gap: Spacing.md,
    justifyContent: 'center',
  },
  portalBtnTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
    textAlign: 'center',
  },
  portalBtnUrl: {
    fontSize: FontSize.xs,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  orText: {
    fontSize: FontSize.sm,
    color: colors.textMuted,
    marginVertical: Spacing.xl,
  },
  logoutBtn: {
    borderWidth: 1.5,
    borderColor: Colors.danger,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing['4xl'],
    alignItems: 'center',
    minWidth: 200,
    justifyContent: 'center',
  },
  logoutText: {
    color: Colors.danger,
    fontWeight: '700',
    fontSize: FontSize.xl,
    textAlign: 'center',
  },
});
