import React from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking} from 'react-native';
import {Colors, Spacing, FontSize, Radius, FontFamily, Shadow, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';
import {SUPPORT_EMAIL, SUPPORT_URL} from '../../config';
import {Icons} from '../../icons';

export default function AboutScreen({navigation}: any) {
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}} activeOpacity={0.7}
        accessibilityRole="button" accessibilityLabel="Go back">
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>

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
        <Text style={styles.sectionTitle}>Contact / Support</Text>
        <TouchableOpacity style={[styles.linkRow, styles.linkBorder]}
          onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} activeOpacity={0.6}
          accessibilityRole="link" accessibilityLabel={`Email support at ${SUPPORT_EMAIL}`}>
          <Text style={styles.linkLabel}>{SUPPORT_EMAIL}</Text>
          <Text style={styles.linkArrow}>→</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow}
          onPress={() => Linking.openURL(SUPPORT_URL)} activeOpacity={0.6}
          accessibilityRole="link" accessibilityLabel="Open Support Center">
          <Text style={styles.linkLabel}>Support Center</Text>
          <Text style={styles.linkArrow}>→</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Legal</Text>
        {[
          {label: 'Terms of Service', url: 'https://payguard.io/terms'},
          {label: 'Privacy Policy', url: 'https://payguard.io/privacy'},
          {label: 'Escrow Agreement', url: 'https://payguard.io/escrow-terms'},
        ].map((item, i) => (
          <TouchableOpacity key={i} style={[styles.linkRow, i < 2 && styles.linkBorder]}
            onPress={() => Linking.openURL(item.url)} activeOpacity={0.6}
            accessibilityRole="link" accessibilityLabel={`Open ${item.label}`}>
            <Text style={styles.linkLabel}>{item.label}</Text>
            <Text style={styles.linkArrow}>→</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.copyright}>© 2026 PayGuard. All rights reserved.</Text>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: Spacing['5xl']},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg},
  brandSection: {alignItems: 'center', marginBottom: Spacing['3xl']},
  logo: {width: 72, height: 72, borderRadius: Radius.xl, backgroundColor: Colors.accent,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md,
    ...Shadow.md},
  logoText: {color: colors.onAccent, fontWeight: '700', fontSize: 30, fontFamily: FontFamily.bold},
  appName: {fontSize: FontSize['6xl'], fontWeight: '700', color: Colors.accent, letterSpacing: -0.5,
    marginBottom: 6, fontFamily: FontFamily.bold},
  tagline: {fontSize: FontSize.md, color: colors.textSecondary, fontStyle: 'italic',
    fontFamily: FontFamily.regular, marginBottom: 6},
  version: {fontSize: FontSize.sm, color: colors.textMuted, fontFamily: FontFamily.regular},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, overflow: 'hidden', marginBottom: Spacing.lg, ...Shadow.sm},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text,
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border,
    fontFamily: FontFamily.bold},
  aboutText: {padding: Spacing.lg, fontSize: FontSize.md, color: colors.textSecondary,
    lineHeight: 24, fontFamily: FontFamily.regular},
  linkRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  linkBorder: {borderBottomWidth: 1, borderBottomColor: colors.border},
  linkLabel: {fontSize: FontSize.md, color: Colors.accent, fontFamily: FontFamily.medium},
  linkArrow: {fontSize: FontSize.lg, color: colors.textMuted},
  copyright: {textAlign: 'center', fontSize: FontSize.xs, color: colors.textMuted,
    marginBottom: Spacing['4xl'], fontFamily: FontFamily.regular},
});
