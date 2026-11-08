import React, {useState} from 'react';
import {
  View, Text, Image, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useTheme} from '../../context/ThemeContext';
import {Colors, Spacing, FontSize, Radius, FontFamily, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';
import PasswordInput from '../../components/PasswordInput';

export default function LoginScreen({navigation, route}: any) {
  const {login} = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  // The return URL to navigate to after successful login
  const returnUrl = route?.params?.returnUrl;

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setError(
        "What happened: Login credentials missing\nWhy it happened: Both email and password are needed to sign in\nAction: Enter your email and password and try again"
      );
      return;
    }
    setLoading(true);
    setError(null);
    const err = await login(email.trim(), password);
    setLoading(false);
    if (err) {
      setError(err);
    } else if (returnUrl) {
      // Navigate to the intended destination after login
      navigation.navigate(returnUrl);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.brand}>
          <Image source={require('../../../assets/logo.png')} style={styles.logo} accessibilityLabel="PayGuard" />
          <Text style={styles.brandName}>payguard</Text>
          <Text style={styles.tagline}>Secure Escrow Payments</Text>
        </View>

        {error && (
          <View style={styles.alert} accessibilityRole="alert">
            <Text style={styles.alertText}>{error}</Text>
          </View>
        )}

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

          <Text style={styles.label}>Password</Text>
          <PasswordInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Password"
          />

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Sign in"
            accessibilityState={{disabled: loading, busy: loading}}>
            {loading ? (
              <ActivityIndicator color={colors.onAccent} size="small"
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            ) : (
              <Text style={styles.buttonText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          onPress={() => navigation.navigate('ForgotPassword')}
          accessibilityRole="link"
          accessibilityLabel="Forgot password">
          <Text style={styles.linkSmall}>Forgot Password?</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => navigation.navigate('AcceptanceContract')}
          accessibilityRole="link"
          accessibilityLabel="Create an account">
          <Text style={styles.link}>Create an account</Text>
        </TouchableOpacity>

        {/* Reachable pre-login on purpose: if the API address is wrong, signing in
            fails and this is the only way to correct it. */}
        <TouchableOpacity
          onPress={() => navigation.navigate('ServerSettings')}
          accessibilityRole="link"
          accessibilityLabel="Server settings"
          testID="login-server-settings">
          <Text style={styles.linkSmall}>Trouble connecting? Server settings</Text>
        </TouchableOpacity>

        <View style={styles.trust}>
          <Text style={styles.trustBadge}>256-bit Encryption</Text>
          <Text style={styles.trustBadge}>Escrow Protected</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  scroll: {flexGrow: 1, justifyContent: 'center', padding: Spacing.xl},
  brand: {alignItems: 'center', marginBottom: Spacing['3xl']},
  // The mark is a gold circle on a transparent background and is cropped tight to
  // its own edge, so it fills the box exactly — no white plate behind it.
  logo: {
    width: 48, height: 48,
    marginBottom: Spacing.md,
  },
  brandName: {
    fontSize: FontSize['4xl'],
    color: Colors.accent,
    fontFamily: FontFamily.brand,
    letterSpacing: 0.5,
  },
  tagline: {fontSize: FontSize.md, color: colors.textSecondary, marginTop: 4},
  alert: {
    backgroundColor: Colors.dangerLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.lg,
    borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)',
  },
  alertText: {color: Colors.danger, fontSize: FontSize.md, fontWeight: '500'},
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
  linkSmall: {color: colors.textSecondary, textAlign: 'center', marginTop: Spacing.md, fontWeight: '400', fontSize: FontSize.sm},
  trust: {flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm, marginTop: Spacing['3xl']},
  trustBadge: {
    fontSize: FontSize.xs, color: Colors.accent, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: Colors.accentLight, borderRadius: Radius.sm, overflow: 'hidden',
  },
});
