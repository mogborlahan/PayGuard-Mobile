import React, {useState} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useTheme} from '../../context/ThemeContext';
import ServerAddressEditor from '../../components/ServerAddressEditor';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';

export default function SettingsScreen({navigation}: any) {
  const {user, logout} = useAuth();
  const {mode, toggle: toggleTheme, colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
  };

  const sections = [
    {
      title: 'Appearance',
      items: [
        {label: 'Dark Mode', value: mode === 'dark', onChange: () => toggleTheme()},
      ],
    },
    {
      title: 'Notifications',
      items: [
        {label: 'Push Notifications', value: pushEnabled, onChange: setPushEnabled},
        {label: 'Email Notifications', value: emailEnabled, onChange: setEmailEnabled},
      ],
    },
    {
      title: 'Security',
      items: [
        {label: 'Biometric Login', value: biometricEnabled, onChange: setBiometricEnabled},
      ],
    },
    {
      title: 'Preferences',
      items: [
        {label: 'Currency', value: 'NGN', isInfo: true},
      ],
    },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        accessibilityRole="button" accessibilityLabel="Go back">
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>
      <Text style={styles.title}>Settings</Text>

      {/* Profile Summary */}
      <TouchableOpacity style={styles.profileCard} onPress={() => navigation.navigate('Profile')}
        accessibilityRole="button" accessibilityLabel="Open your profile">
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.firstName?.[0]}{user?.lastName?.[0]}
          </Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.profileName}>{user?.firstName} {user?.lastName}</Text>
          <Text style={styles.profileEmail}>{user?.email}</Text>
          <Text style={styles.profileKyc}>KYC: {user?.kycStatus || 'Not Submitted'}</Text>
        </View>
        <Icons.ChevronRight size={20} color={colors.textMuted} />
      </TouchableOpacity>

      {sections.map((section, sIdx) => (
        <View key={sIdx} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.sectionCard}>
            {section.items.map((item, iIdx) => (
              <View key={iIdx} style={[styles.settingRow, iIdx < section.items.length - 1 && styles.settingBorder]}>
                <Text style={styles.settingLabel}>{item.label}</Text>
                {(item as any).isInfo ? (
                  <Text style={styles.settingValue}>{(item as any).value as string}</Text>
                ) : (
                  <Switch
                    value={(item as any).value as boolean}
                    onValueChange={(item as any).onChange as (v: boolean) => void}
                    trackColor={{false: colors.inputBorder, true: Colors.accentTrack}}
                    thumbColor={(item as any).value ? Colors.accent : colors.textMuted}
                    accessibilityLabel={item.label}
                  />
                )}
              </View>
            ))}
          </View>
        </View>
      ))}

      {/* Connection — pin the API server when automatic discovery can't find it.
          The editor is shared with the pre-login Server settings screen. */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Connection</Text>
        <ServerAddressEditor />
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} disabled={loggingOut}
        accessibilityRole="button" accessibilityLabel="Sign out"
        accessibilityState={{disabled: loggingOut, busy: loggingOut}}>
        <Text style={styles.logoutText}>{loggingOut ? 'Logging out...' : 'Sign Out'}</Text>
      </TouchableOpacity>

      <Text style={styles.version}>PayGuard v2.0.0</Text>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text, marginBottom: Spacing.xl},
  profileCard: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: Radius.xl, padding: Spacing.lg,
    marginBottom: Spacing.xl},
  avatar: {width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md},
  avatarText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl},
  profileInfo: {flex: 1},
  profileName: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text},
  profileEmail: {fontSize: FontSize.sm, color: colors.textSecondary, marginTop: 2},
  profileKyc: {fontSize: FontSize.xs2, color: colors.textMuted, marginTop: 2},
  section: {marginBottom: Spacing.xl},
  sectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: colors.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, paddingLeft: 4},
  sectionCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, overflow: 'hidden'},
  settingRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  settingBorder: {borderBottomWidth: 1, borderBottomColor: colors.border},
  settingLabel: {fontSize: FontSize.md, color: colors.text},
  settingValue: {fontSize: FontSize.sm, color: colors.textMuted},
  logoutBtn: {borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.lg,
    justifyContent: 'center',},
  logoutText: {color: Colors.danger, fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
  version: {textAlign: 'center', fontSize: FontSize.xs, color: colors.textMuted, marginBottom: Spacing['2xl']},
});
