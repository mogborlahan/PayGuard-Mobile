import React, {useState} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useTheme} from '../../context/ThemeContext';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';
import {Icons} from '../../icons';
import PasswordInput from '../../components/PasswordInput';

export default function ResetPasswordScreen({navigation, route}: any) {
  const {resetPassword} = useAuth();
  const toast = useToast();
  const email = route?.params?.email || '';
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const handleReset = async () => {
    if (!code.trim()) { toast.show(
        'What happened: Reset code missing\nWhy it happened: The password reset code was not provided\nAction: Paste the reset code from your email and try again',
        'warning'
      ); return; }
    if (!newPassword || newPassword.length < 12) { toast.show(
        'What happened: Password invalid\nWhy it happened: Password must be at least 12 characters with uppercase, lowercase, digit, and special character\nAction: Provide a valid password and try again',
        'warning'
      ); return; }
    if (newPassword !== confirmPassword) { toast.show(
        'What happened: Passwords do not match\nWhy it happened: The confirmation password does not match the new password\nAction: Re-enter the same password and try again',
        'warning'
      ); return; }
    setLoading(true);
    const err = await resetPassword(email, code.trim(), newPassword);
    setLoading(false);
    if (err) { toast.show(err, 'error'); return; }
    toast.show('Password reset successfully', 'success');
    navigation.navigate('Login');
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.brand}>
          <Text style={styles.title}>Reset Password</Text>
          <Text style={styles.subtitle}>Enter the reset code from the email sent to {email || 'your email'} and choose a new password</Text>
        </View>
        <View style={styles.form}>
          <Text style={styles.label}>Reset Code</Text>
          {/* The reset code is the full token from the email (NOT a 6-digit PIN) —
              keep it a free-text field so pasting the emailed code works. */}
          <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="Paste the code from your email" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} textContentType="oneTimeCode" accessibilityLabel="Reset code" />
          <Text style={styles.label}>New Password</Text>
          <PasswordInput style={styles.input} value={newPassword} onChangeText={setNewPassword} placeholder="Min 12 characters" placeholderTextColor={colors.textMuted} accessibilityLabel="New password" />
          <Text style={styles.label}>Confirm Password</Text>
          <PasswordInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" placeholderTextColor={colors.textMuted} accessibilityLabel="Confirm password" />
          <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]} onPress={handleReset} disabled={loading} activeOpacity={0.8}
            accessibilityRole="button" accessibilityLabel="Reset password"
            accessibilityState={{disabled: loading, busy: loading}}>
            {loading ? <ActivityIndicator color={colors.onAccent} size="small" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" /> : <Text style={styles.buttonText}>Reset Password</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  scroll: {flexGrow: 1, justifyContent: 'center', padding: Spacing.xl},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg},
  brand: {alignItems: 'center', marginBottom: Spacing['3xl']},
  title: {fontSize: FontSize['5xl'], fontWeight: '700', color: Colors.accent, letterSpacing: -0.5},
  subtitle: {fontSize: FontSize.md, color: colors.textSecondary, marginTop: 8, textAlign: 'center'},
  form: {gap: Spacing.lg},
  label: {fontSize: FontSize.md, fontWeight: '500', color: colors.text},
  input: {
    backgroundColor: colors.inputBg, borderWidth: 1.5, borderColor: colors.inputBorder,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text,
    fontSize: FontSize.lg, minHeight: 48,
  },
  button: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', minHeight: 48,
    justifyContent: 'center', marginTop: Spacing.sm,
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,
  },
  buttonDisabled: {opacity: 0.5},
  buttonText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl, textAlign: 'center'},
  link: {color: Colors.accent, textAlign: 'center', marginTop: Spacing.xl, fontWeight: '500'},
});
