import React from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

export default function ProfileScreen({navigation}: any) {
  const {user} = useAuth();

  const fields = [
    {label: 'First Name', value: user?.firstName || '-'},
    {label: 'Last Name', value: user?.lastName || '-'},
    {label: 'Email', value: user?.email || '-'},
    {label: 'Phone', value: user?.phone || 'Not provided'},
    {label: 'User ID', value: user?.userId || '-'},
    {label: 'KYC Status', value: user?.kycStatus || 'Not Submitted'},
    {label: 'Roles', value: user?.roles?.join(', ') || 'User'},
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.firstName?.[0]}{user?.lastName?.[0]}
          </Text>
        </View>
        <View style={styles.profileHeaderInfo}>
          <Text style={styles.name}>{user?.firstName} {user?.lastName}</Text>
          <Text style={styles.email}>{user?.email}</Text>
          <Text style={styles.phone}>{user?.phone || 'Phone not provided'}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Account Details</Text>
        {fields.map((f, i) => (
          <View key={i} style={[styles.row, i < fields.length - 1 && styles.rowBorder]}>
            <Text style={styles.label}>{f.label}</Text>
            <Text style={styles.value}>{f.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.trustCard}>
        <Text style={styles.trustTitle}> Security</Text>
        <Text style={styles.trustText}>Your account is protected with 256-bit encryption and secure escrow protocols.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  profileHeader: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing['3xl'], gap: Spacing.lg},
  avatar: {width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center'},
  avatarText: {color: '#000', fontWeight: '700', fontSize: 26},
  profileHeaderInfo: {flex: 1},
  name: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.light.text, marginBottom: 2},
  email: {fontSize: FontSize.md, color: Colors.light.textSecondary, marginBottom: 2},
  phone: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  card: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text,
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  row: {flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md},
  rowBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  label: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  value: {fontSize: FontSize.sm, color: Colors.light.text, fontWeight: '500'},
  trustCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg},
  trustTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.sm},
  trustText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 20},
});
