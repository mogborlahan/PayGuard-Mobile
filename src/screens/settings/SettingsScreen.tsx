import React, {useState} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useTheme} from '../../context/ThemeContext';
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
        {label: 'API Base URL', value: 'http://localhost:5001', isInfo: true},
      ],
    },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>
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
        <Text style={styles.profileArrow}></Text>
      </TouchableOpacity>

      {sections.map((section, sIdx) => (
        <View key={sIdx} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.sectionCard}>
            {section.items.map((item, iIdx) => (
              <View key={iIdx} style={[styles.settingRow, iIdx < section.items.length - 1 && styles.settingBorder]}>
                <Text style={styles.settingLabel}>{item.label}</Text>
                {'onChange' in item ? (
                  (item as any).isInfo ? (
                    <Text style={styles.settingValue}>{(item as any).value as string}</Text>
                  ) : (
                    <Switch
                      value={item.value as boolean}
                      onValueChange={item.onChange as (v: boolean) => void}
                      trackColor={{false: '#30363d', true: 'rgba(212,175,55,0.3)'}}
                      thumbColor={item.value ? Colors.accent : '#8b949e'}
                    />
                  )
                ) : null}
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
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.xl},
  profileCard: {flexDirection: 'row', alignItems: 'center', backgroundColor: '#161b22',
    borderWidth: 1, borderColor: '#30363d', borderRadius: Radius.xl, padding: Spacing.lg,
    marginBottom: Spacing.xl},
  avatar: {width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md},
  avatarText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  profileInfo: {flex: 1},
  profileName: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text},
  profileEmail: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginTop: 2},
  profileKyc: {fontSize: 11, color: Colors.light.textMuted, marginTop: 2},
  profileArrow: {fontSize: 24, color: Colors.light.textMuted},
  section: {marginBottom: Spacing.xl},
  sectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, paddingLeft: 4},
  sectionCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, overflow: 'hidden'},
  settingRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  settingBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  settingLabel: {fontSize: FontSize.md, color: Colors.light.text},
  settingValue: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  logoutBtn: {borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.lg},
  logoutText: {color: Colors.danger, fontWeight: '700', fontSize: FontSize.xl},
  version: {textAlign: 'center', fontSize: FontSize.xs, color: Colors.light.textMuted, marginBottom: Spacing['2xl']},
});
