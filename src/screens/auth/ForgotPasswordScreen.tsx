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

export default function ForgotPasswordScreen({navigation}: any) {
  const {forgotPassword} = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const handleSend = async () => {
    if (!email.trim()) { toast.show(
        'What happened: Email missing\nWhy it happened: An email address is required to send a password reset code\nAction: Enter your email address and try again',
        'warning'
      ); return; }
    setLoading(true);
    const err = await forgotPassword(email.trim());
    setLoading(false);
    if (err) { toast.show(err, 'error'); return; }
    setSent(true);
    toast.show('Reset code sent to your email', 'success');
  };

  if (sent) {
    return (
      <View style={styles.container}>
        <View style={styles.sentContainer}>
          <Text style={styles.sentIcon}>✓</Text>
          <Text style={styles.sentTitle}>Check Your Email</Text>
          <Text style={styles.sentMessage}>
            A password reset code has been sent to {email}.{'\n'}Enter the reset code from the email and choose a new password.
          </Text>
          <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('ResetPassword', {email})} activeOpacity={0.8}
            accessibilityRole="button" accessibilityLabel="Enter reset code">
            <Text style={styles.buttonText}>Enter Reset Code</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setSent(false); setEmail(''); }}
            accessibilityRole="button" accessibilityLabel="Send to a different email">
            <Text style={styles.link}>Send to a different email</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.brand}>
          <Text style={styles.title}>Forgot Password</Text>
          <Text style={styles.subtitle}>Enter your email to receive a reset code</Text>
        </View>
        <View style={styles.form}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email"
          />
          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleSend} disabled={loading} activeOpacity={0.8}
            accessibilityRole="button" accessibilityLabel="Send reset code"
            accessibilityState={{disabled: loading, busy: loading}}>
            {loading ? <ActivityIndicator color={colors.onAccent} size="small"
              accessibilityElementsHidden importantForAccessibility="no-hide-descendants" /> : <Text style={styles.buttonText}>Send Reset Code</Text>}
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Login')}
          accessibilityRole="link" accessibilityLabel="Back to sign in">
          <Text style={styles.link}>Back to Sign In</Text>
        </TouchableOpacity>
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
  sentContainer: {flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl, backgroundColor: colors.bg},
  sentIcon: {fontSize: 48, color: Colors.success, marginBottom: Spacing.lg},
  sentTitle: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text, marginBottom: Spacing.md},
  sentMessage: {fontSize: FontSize.md, color: colors.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: Spacing.xl},
});
