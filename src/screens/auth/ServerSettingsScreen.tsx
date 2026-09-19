import React from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform, KeyboardAvoidingView} from 'react-native';
import ServerAddressEditor from '../../components/ServerAddressEditor';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';

/**
 * Pre-login counterpart to Settings → Connection.
 *
 * If the API address is wrong the login screen cannot be used at all, which is
 * exactly when the setting has to be reachable — so this lives in the auth stack
 * (Login → Server settings) and shares the editor with Settings.
 */
export default function ServerSettingsScreen({navigation}: any) {
  const styles = useThemedStyles(makeStyles);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>

        <Text style={styles.title}>Server Settings</Text>
        <Text style={styles.subtitle}>
          Point the app at a specific PayGuard API address. Use this when the server
          cannot be found automatically — for example after the host machine's IP
          address changes.
        </Text>

        <View style={styles.editor}>
          <ServerAddressEditor />
        </View>

        <TouchableOpacity
          style={styles.doneBtn}
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Done">
          <Text style={styles.doneText}>Done</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  content: {flexGrow: 1, padding: Spacing.xl},
  backBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, justifyContent: 'center',
    alignItems: 'center', marginBottom: Spacing.lg,
  },
  title: {fontSize: FontSize['3xl'], fontWeight: '700', color: colors.text, marginBottom: Spacing.sm},
  subtitle: {fontSize: FontSize.md, color: colors.textSecondary, lineHeight: 21, marginBottom: Spacing.xl},
  editor: {marginBottom: Spacing.xl},
  doneBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg, minHeight: 48,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.lg,
  },
  doneText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl},
});
