import React, {useState} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useTheme} from '../../context/ThemeContext';
import {Icons} from '../../icons';
import {getDefaultBaseUrl} from '../../utils/network';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

export default function SettingsScreen({navigation}: any) {
  const {user, logout} = useAuth();
  const {mode, toggle: toggleTheme} = useTheme();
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
        {label: 'API Base URL', value: getDefaultBaseUrl(), isInfo: true},
      ],
    },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>
      <Text style={styles.title}>Settings</Text>

      {/* Profile Summary */}
      <TouchableOpacity style={styles.profileCard} onPress={() => navigation.navigate('Profile')}>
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
        <Icons.ChevronRight size={20} color={Colors.dark.textMuted} />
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
                    trackColor={{false: '#30363d', true: 'rgba(212,175,55,0.3)'}}
                    thumbColor={(item as any).value ? Colors.accent : '#8b949e'}
                  />
                )}
              </View>
            ))}
          </View>
        </View>
      ))}

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} disabled={loggingOut}>
        <Text style={styles.logoutText}>{loggingOut ? 'Logging out...' : 'Sign Out'}</Text>
      </TouchableOpacity>

      <Text style={styles.version}>PayGuard v2.0.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d', justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.dark.text, marginBottom: Spacing.xl},
  profileCard: {flexDirection: 'row', alignItems: 'center', backgroundColor: '#161b22',
    borderWidth: 1, borderColor: '#30363d', borderRadius: Radius.xl, padding: Spacing.lg,
    marginBottom: Spacing.xl},
  avatar: {width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md},
  avatarText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  profileInfo: {flex: 1},
  profileName: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text},
  profileEmail: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginTop: 2},
  profileKyc: {fontSize: 11, color: Colors.dark.textMuted, marginTop: 2},
  section: {marginBottom: Spacing.xl},
  sectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.dark.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, paddingLeft: 4},
  sectionCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, overflow: 'hidden'},
  settingRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  settingBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  settingLabel: {fontSize: FontSize.md, color: Colors.dark.text},
  settingValue: {fontSize: FontSize.sm, color: Colors.dark.textMuted},
  logoutBtn: {borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.lg,
    justifyContent: 'center',},
  logoutText: {color: Colors.danger, fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
  version: {textAlign: 'center', fontSize: FontSize.xs, color: Colors.dark.textMuted, marginBottom: Spacing['2xl']},
});
