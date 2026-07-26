import React from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking} from 'react-native';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

export default function AboutScreen({navigation}: any) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <View style={styles.brandSection}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>PG</Text>
        </View>
        <Text style={styles.appName}>PayGuard</Text>
        <Text style={styles.tagline}>"Pay First Without Risk"</Text>
        <Text style={styles.version}>Version 2.0.0</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>About</Text>
        <Text style={styles.aboutText}>
          PayGuard is a transaction protection platform for Nigerian online commerce.
          Buyers pay into an escrow account; funds are released to the seller only after
          delivery confirmation. This eliminates the trust gap in peer-to-peer online transactions.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Legal</Text>
        {[
          {label: 'Terms of Service', url: 'https://payguard.io/terms'},
          {label: 'Privacy Policy', url: 'https://payguard.io/privacy'},
          {label: 'Escrow Agreement', url: 'https://payguard.io/escrow-terms'},
        ].map((item, i) => (
          <TouchableOpacity key={i} style={[styles.linkRow, i < 2 && styles.linkBorder]}
            onPress={() => Linking.openURL(item.url)}>
            <Text style={styles.linkLabel}>{item.label}</Text>
            <Text style={styles.linkArrow}></Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Tech Stack</Text>
        {[
          {label: 'Framework', value: 'React Native'},
          {label: 'Backend', value: '.NET 10 + F#'},
          {label: 'Database', value: 'PostgreSQL 16'},
          {label: 'Cache', value: 'Redis 7'},
          {label: 'Payments', value: 'Paystack'},
        ].map((item, i) => (
          <View key={i} style={[styles.row, i < 4 && styles.rowBorder]}>
            <Text style={styles.label}>{item.label}</Text>
            <Text style={styles.value}>{item.value}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.copyright}>© 2026 PayGuard. All rights reserved.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  brandSection: {alignItems: 'center', marginBottom: Spacing['3xl']},
  logo: {width: 64, height: 64, borderRadius: Radius.md, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  logoText: {color: '#000', fontWeight: '700', fontSize: 28},
  appName: {fontSize: 32, fontWeight: '700', color: Colors.accent, letterSpacing: -0.5, marginBottom: 4},
  tagline: {fontSize: FontSize.md, color: Colors.light.textSecondary, fontStyle: 'italic', marginBottom: 4},
  version: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  card: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text,
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  aboutText: {padding: Spacing.lg, fontSize: FontSize.md, color: Colors.light.textSecondary, lineHeight: 22},
  linkRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  linkBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  linkLabel: {fontSize: FontSize.md, color: Colors.accent},
  linkArrow: {fontSize: 20, color: Colors.light.textMuted},
  row: {flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md},
  rowBorder: {borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  label: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  value: {fontSize: FontSize.sm, color: Colors.light.text, fontWeight: '500'},
  copyright: {textAlign: 'center', fontSize: FontSize.xs, color: Colors.light.textMuted, marginBottom: Spacing['4xl']},
});
