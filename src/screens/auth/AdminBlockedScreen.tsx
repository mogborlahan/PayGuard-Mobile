import React, {useState} from 'react';
import {View, Text, StyleSheet, TouchableOpacity, Linking, ActivityIndicator} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

const ADMIN_PORTAL_URL = 'http://localhost:5002/admin';

export default function AdminBlockedScreen() {
  const {user, logout} = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleOpenPortal = () => {
    Linking.openURL(ADMIN_PORTAL_URL).catch(() => {});
  };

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

        {/* Admin Portal Button */}
        <TouchableOpacity style={styles.portalBtn} onPress={handleOpenPortal} activeOpacity={0.8}>
          <Text style={styles.portalBtnIcon}></Text>
          <View style={styles.portalBtnText}>
            <Text style={styles.portalBtnTitle}>Open Admin Portal</Text>
            <Text style={styles.portalBtnUrl}>{ADMIN_PORTAL_URL}</Text>
          </View>
        </TouchableOpacity>

        <Text style={styles.orText}> or </Text>

        {/* Sign Out */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} disabled={loggingOut}>
          {loggingOut ? (
            <ActivityIndicator color={Colors.danger} size="small" />
          ) : (
            <Text style={styles.logoutText}>Sign Out</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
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
    fontSize: 40,
  },
  title: {
    fontSize: FontSize['4xl'],
    fontWeight: '700',
    color: Colors.light.text,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.md,
    color: Colors.light.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing['3xl'],
    paddingHorizontal: Spacing.lg,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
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
    color: '#000',
    fontWeight: '700',
    fontSize: FontSize.xl,
  },
  infoText: {
    flex: 1,
  },
  infoName: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: Colors.light.text,
  },
  infoEmail: {
    fontSize: FontSize.sm,
    color: Colors.light.textSecondary,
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
    backgroundColor: '#0d1117',
    borderWidth: 1.5,
    borderColor: Colors.accent,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    width: '100%',
    gap: Spacing.md,
  },
  portalBtnIcon: {
    fontSize: 24,
  },
  portalBtnText: {
    flex: 1,
  },
  portalBtnTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
  },
  portalBtnUrl: {
    fontSize: FontSize.xs,
    color: Colors.light.textMuted,
    marginTop: 2,
  },
  orText: {
    fontSize: FontSize.sm,
    color: Colors.light.textMuted,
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
  },
  logoutText: {
    color: Colors.danger,
    fontWeight: '700',
    fontSize: FontSize.xl,
  },
});
