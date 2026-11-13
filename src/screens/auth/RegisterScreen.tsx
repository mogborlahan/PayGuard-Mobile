import React, {useState, useEffect} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAuth} from '../../context/AuthContext';
import {useTheme} from '../../context/ThemeContext';
import OtpInput from '../../components/OtpInput';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, TouchSlop, FontFamily, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';

type Step = 'nin' | 'ninConfirm' | 'email' | 'otp' | 'phone' | 'phoneOtp' | 'credentials' | 'done';

export default function RegisterScreen({navigation, route}: any) {
  const {registerNin, setEmail, verifyEmail, setPhone, verifyPhone, setupCredentials} = useAuth();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const contractVersion = route?.params?.contractVersion;
  const contractAccepted = route?.params?.contractAccepted === true && typeof contractVersion === 'string' && contractVersion.length > 0;
  const startFresh = route?.params?.startFresh === true;

  // Keep the contract as a real gate even if this route is opened directly (for
  // example through a deep link), rather than relying only on LoginScreen.
  useEffect(() => {
    if (!contractAccepted) navigation.replace('AcceptanceContract');
  }, [contractAccepted, navigation]);

  const [step, setStep] = useState<Step>('nin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [nin, setNin] = useState('');
  const [ninLast4, setNinLast4] = useState('');
  const [consent, setConsent] = useState(false);
  const ninIsValid = /^\d{11}$/.test(nin.trim());
  const [ninIdentity, setNinIdentity] = useState<{firstName?: string; lastName?: string; photoUrl?: string} | null>(null);
  const [email, setEmailField] = useState('');
  const [otp, setOtp] = useState('');
  const [phone, setPhoneField] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Username format matches the backend DTO: ^[a-z0-9_-]{3,20}$
  const usernameIsValid = /^[a-z0-9_-]{3,20}$/.test(username.trim());

  // Live password complexity checks — each turns green when its criterion is met.
  const complexityChecks = [
    {key: 'length', label: 'At least 12 characters', ok: password.length >= 12},
    {key: 'upper', label: 'One uppercase letter', ok: /[A-Z]/.test(password)},
    {key: 'lower', label: 'One lowercase letter', ok: /[a-z]/.test(password)},
    {key: 'digit', label: 'One number', ok: /\d/.test(password)},
    {key: 'special', label: 'One special character', ok: /[^\da-zA-Z]/.test(password)},
  ];
  const passwordIsValid = complexityChecks.every(c => c.ok);
  const passwordPassed = password !== '' && passwordIsValid;
  const passwordTouched = password !== '';
  const confirmMatches = password !== '' && confirmPassword !== '' && confirmPassword === password;
  const emailOtpReady = otp.length === 6;
  const phoneOtpReady = phoneOtp.length === 6;

  // Stored across steps
  const [registrationToken, setRegistrationToken] = useState('');

  // Registration progress persistence — matches the web app's sessionStorage resume
  // (pg_reg_state). The password is intentionally never persisted. Until the saved
  // state has been restored, the save effect stays dormant so a fresh render can't
  // clobber in-flight progress with empty fields.
  const REG_STORAGE_KEY = 'pg_reg_state';
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = startFresh ? null : await AsyncStorage.getItem(REG_STORAGE_KEY);
        if (startFresh) await AsyncStorage.removeItem(REG_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved?.registrationToken) {
            setRegistrationToken(saved.registrationToken);
            if (saved.step) setStep(saved.step as Step);
            if (saved.ninLast4) setNinLast4(saved.ninLast4);
            if (saved.email) setEmailField(saved.email);
            if (saved.phone) setPhoneField(saved.phone);
            if (saved.ninIdentity) setNinIdentity(saved.ninIdentity);
          }
        }
      } catch { /* corrupted/absent saved state — start fresh */ }
      setHydrated(true);
    })();
  }, [startFresh]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(REG_STORAGE_KEY, JSON.stringify({
      registrationToken, step, email, phone, ninIdentity, ninLast4,
    })).catch(() => {});
  }, [hydrated, registrationToken, step, email, phone, ninIdentity, ninLast4]);

  const clearProgress = () => AsyncStorage.removeItem(REG_STORAGE_KEY).catch(() => {});

  const startOver = () => {
    clearProgress();
    setRegistrationToken('');
    setNin('');
    setNinIdentity(null);
    setNinLast4('');
    setEmailField('');
    setOtp('');
    setPhoneField('');
    setPhoneOtp('');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
    setStep('nin');
  };

  const handleRegisterNin = async () => {
    if (!nin.trim() || nin.trim().length !== 11) {
      setError(
        "What happened: NIN validation failed\nWhy it happened: The National Identification Number must be exactly 11 digits\nAction: Enter your valid 11-digit NIN and try again"
      );
      return;
    }
    if (!consent) {
      setError(
        "What happened: Consent required\nWhy it happened: You must authorize NIN verification to create an account\nAction: Tick the authorization box and continue"
      );
      return;
    }
    setLoading(true);
    setError(null);
    const result = await registerNin(nin.trim(), true, contractVersion);
    setLoading(false);
    if (typeof result === 'string') {
      setError(result);
    } else {
      setRegistrationToken(result.registrationToken);
      setNinLast4(nin.trim().slice(-4));
      if (result.firstName || result.lastName || result.photoUrl) {
        // Show masked identity confirmation before proceeding
        setNinIdentity({
          firstName: result.firstName,
          lastName: result.lastName,
          photoUrl: result.photoUrl,
        });
        setStep('ninConfirm');
      } else {
        setStep('email');
      }
    }
  };

  const handleSetEmail = async () => {
    if (!email.trim()) {
      setError(
        "What happened: Email missing\nWhy it happened: An email address is required to send a verification code\nAction: Enter your email and try again"
      );
      return;
    }
    setLoading(true);
    setError(null);
    const err = await setEmail(registrationToken, email.trim());
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      setStep('otp');
    }
  };

  const handleVerifyEmail = async () => {
    if (!emailOtpReady) {
      setError('Enter the 6-digit code.');
      return;
    }
    setLoading(true);
    setError(null);
    const err = await verifyEmail(email.trim(), otp.trim());
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      setStep('phone');
    }
  };

  const handleSetPhone = async () => {
    if (!phone.trim() || phone.trim().length < 7) {
      setError(
        "What happened: Phone number invalid\nWhy it happened: A valid phone number (at least 7 digits) is required for voice OTP\nAction: Enter your phone number and try again"
      );
      return;
    }
    setLoading(true);
    setError(null);
    const err = await setPhone(registrationToken, phone.trim());
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      setStep('phoneOtp');
    }
  };

  const handleVerifyPhone = async () => {
    if (!phoneOtpReady) {
      setError('Enter the 6-digit code.');
      return;
    }
    setLoading(true);
    setError(null);
    const err = await verifyPhone(phone.trim(), phoneOtp.trim());
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      setStep('credentials');
    }
  };

  const handleSetupCredentials = async () => {
    if (!username.trim()) {
      setError(
        "What happened: Username missing\nWhy it happened: A username is needed to create your account\nAction: Choose a username (3-20 chars, lowercase, digits, underscore, hyphen) and try again"
      );
      return;
    }
    if (!usernameIsValid) {
      setError('Username must be 3-20 characters using only lowercase letters, digits, underscore (_), or hyphen (-)');
      return;
    }
    if (!passwordIsValid) {
      setError('Password must be at least 12 characters with uppercase, lowercase, digit, and special character');
      return;
    }
    if (!confirmPassword.trim() || !confirmMatches) {
      setError(
        "What happened: Passwords do not match\nWhy it happened: The confirmation password does not match the original password\nAction: Re-enter the same password and try again"
      );
      return;
    }
    setLoading(true);
    setError(null);
    const err = await setupCredentials(registrationToken, username.trim(), password);
    setLoading(false);
    if (err) {
      setError(err);
    } else {
      clearProgress();
      setStep('done');
    }
  };

  const maskName = (name?: string): string => {
    if (!name) return '';
    if (name.length <= 3) return name + '•••';
    return name.substring(0, 3) + '•••';
  };

  const renderStep = () => {
    switch (step) {
      case 'nin':
        return (
          <>
            <Text style={styles.title}>Step 1 of 6</Text>
            <Text style={styles.subtitle}>Enter your National Identification Number (NIN)</Text>
            <View>
              <Text style={styles.label}>NIN</Text>
              <TextInput style={styles.input} value={nin} onChangeText={setNin}
                placeholder="11-digit NIN" placeholderTextColor={colors.textMuted}
                keyboardType="number-pad" maxLength={11} />
            </View>
            <TouchableOpacity style={styles.consentBox} onPress={() => setConsent(!consent)} activeOpacity={0.7}
              accessibilityRole="checkbox" accessibilityLabel="Authorize NIN verification" accessibilityState={{checked: consent}}>
              <View style={[styles.checkbox, consent && styles.checkboxChecked]}>
                {consent && <Text style={styles.checkboxMark}>✓</Text>}
              </View>
              <Text style={styles.consentText}>
                I authorize PayGuard to verify my NIN with NIMC to retrieve my name and photograph for identity verification.
              </Text>
            </TouchableOpacity>
            {(!ninIsValid || !consent) && (
              <Text style={styles.consentHint}>
                {!ninIsValid ? 'Enter your 11-digit NIN' : 'Tick the box above to authorize NIN verification and continue'}
              </Text>
            )}
            <TouchableOpacity
              style={[styles.button, (!ninIsValid || !consent || loading) && styles.buttonDisabled]}
              onPress={handleRegisterNin}
              disabled={!ninIsValid || !consent || loading}
              accessibilityRole="button"
              accessibilityState={{disabled: !ninIsValid || !consent || loading}}
              accessibilityLabel="Continue with NIN verification"
              testID="register-nin-continue"
              activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Continue</Text>}
            </TouchableOpacity>
          </>
        );

      case 'ninConfirm':
        return (
          <>
            <Text style={styles.title}>Confirm Your Identity</Text>
            <Text style={styles.subtitle}>
              We found a NIN record. Confirm it is yours to continue. For your privacy, the name is partially masked and the photo is blurred.
            </Text>
            <View style={styles.confirmCard}>
              {ninIdentity?.photoUrl ? (
                <Image source={{uri: ninIdentity.photoUrl}} style={styles.confirmPhoto} blurRadius={6} />
              ) : (
                <View style={[styles.confirmPhoto, styles.confirmPhotoPlaceholder]}>
                  <Text style={styles.confirmPhotoPlaceholderText}>No photo</Text>
                </View>
              )}
              <View style={styles.confirmInfo}>
                <Text style={styles.confirmName}>
                  {maskName(ninIdentity?.firstName)} {maskName(ninIdentity?.lastName)}
                </Text>
                <Text style={styles.confirmSub}>NIN ending {ninLast4 || nin.slice(-4) || '••••'}</Text>
              </View>
            </View>
            <View style={styles.confirmActions}>
              <TouchableOpacity style={[styles.button, styles.buttonSecondary, styles.confirmBtn]}
                onPress={() => {setStep('nin'); setNin(''); setNinLast4(''); setNinIdentity(null);}} activeOpacity={0.8}>
                <Text style={styles.buttonSecondaryText}>Not Me</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.button, styles.confirmBtn]}
                onPress={() => setStep('email')} activeOpacity={0.8}>
                <Text style={styles.buttonText}>Yes, Continue</Text>
              </TouchableOpacity>
            </View>
          </>
        );

      case 'email':
        return (
          <>
            <Text style={styles.title}>Step 2 of 6</Text>
            <Text style={styles.subtitle}>Set your email address</Text>
            <View>
              <Text style={styles.label}>Email</Text>
              <TextInput style={styles.input} value={email} onChangeText={setEmailField}
                placeholder="you@example.com" placeholderTextColor={colors.textMuted}
                keyboardType="email-address" autoCapitalize="none" />
            </View>
            <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]}
              onPress={handleSetEmail} disabled={loading} activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Send Verification Code</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={startOver} activeOpacity={0.7}>
              <Text style={[styles.link, styles.linkMuted]}>Start over</Text>
            </TouchableOpacity>
          </>
        );

      case 'otp':
        return (
          <>
            <Text style={styles.title}>Verify email</Text>
            <Text style={styles.subtitle}>6-digit code sent to your email</Text>
            <OtpInput value={otp}
              onChangeText={next => {setOtp(next); if (error) setError(null);}}
              status={error ? 'error' : 'idle'} autoFocus
              testID="register-email-otp" accessibilityLabel="Email verification code" />
            <TouchableOpacity
              style={[styles.button, (loading || !emailOtpReady) && styles.buttonDisabled]}
              onPress={handleVerifyEmail} disabled={loading || !emailOtpReady}
              accessibilityRole="button" accessibilityState={{disabled: loading || !emailOtpReady}}
              testID="register-email-verify" activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Verify</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => {setOtp(''); setError(null); setStep('email');}} activeOpacity={0.7}>
              <Text style={styles.link}>← Change email</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={startOver} activeOpacity={0.7}>
              <Text style={[styles.link, styles.linkMuted]}>Start over</Text>
            </TouchableOpacity>
          </>
        );

      case 'phone':
        return (
          <>
            <Text style={styles.title}>Step 4 of 6</Text>
            <Text style={styles.subtitle}>Enter your phone number for verification</Text>
            <View>
              <Text style={styles.label}>Phone Number</Text>
              <TextInput style={styles.input} value={phone} onChangeText={setPhoneField}
                placeholder="08012345678" placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad" maxLength={15} />
              <Text style={styles.hint}>A voice OTP will be sent to this number</Text>
            </View>
            <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]}
              onPress={handleSetPhone} disabled={loading} activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Send Voice OTP</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={startOver} activeOpacity={0.7}>
              <Text style={[styles.link, styles.linkMuted]}>Start over</Text>
            </TouchableOpacity>
          </>
        );

      case 'phoneOtp':
        return (
          <>
            <Text style={styles.title}>Verify phone</Text>
            <Text style={styles.subtitle}>6-digit voice code sent to your phone</Text>
            <OtpInput value={phoneOtp}
              onChangeText={next => {setPhoneOtp(next); if (error) setError(null);}}
              status={error ? 'error' : 'idle'} autoFocus
              testID="register-phone-otp" accessibilityLabel="Phone verification code" />
            <TouchableOpacity
              style={[styles.button, (loading || !phoneOtpReady) && styles.buttonDisabled]}
              onPress={handleVerifyPhone} disabled={loading || !phoneOtpReady}
              accessibilityRole="button" accessibilityState={{disabled: loading || !phoneOtpReady}}
              testID="register-phone-verify" activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Verify</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => {setPhoneOtp(''); setError(null); setStep('phone');}} activeOpacity={0.7}>
              <Text style={styles.link}>← Change number</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={startOver} activeOpacity={0.7}>
              <Text style={[styles.link, styles.linkMuted]}>Start over</Text>
            </TouchableOpacity>
          </>
        );

      case 'credentials':
        return (
          <>
            <Text style={styles.title}>Step 6 of 6</Text>
            <Text style={styles.subtitle}>Set your username and password</Text>
            <View>
              <Text style={styles.label}>Username</Text>
              <TextInput style={styles.input} value={username} onChangeText={setUsername}
                placeholder="johndoe (3-20 chars, lowercase)" placeholderTextColor={colors.textMuted}
                autoCapitalize="none" autoCorrect={false}
                maxLength={20} testID="register-username" />
              {username !== '' && !usernameIsValid && (
                <Text style={styles.fieldError}>
                  Username must be 3-20 characters using only lowercase letters, digits, underscore (_), or hyphen (-)
                </Text>
              )}
            </View>

            <View>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrapper}>
                <TextInput style={[styles.input, styles.passwordInput]} value={password} onChangeText={setPassword}
                  placeholder="Min 12 characters" placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false}
                  testID="register-password" />
                <TouchableOpacity
                  style={styles.eyeToggle}
                  onPress={() => setShowPassword(v => !v)}
                  hitSlop={TouchSlop.compact}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  activeOpacity={0.7}>
                  {showPassword
                    ? <Icons.EyeOff size={20} color={colors.textSecondary} />
                    : <Icons.Eye size={20} color={colors.textSecondary} />}
                </TouchableOpacity>
              </View>

              {!passwordPassed && passwordTouched && (
                <View style={styles.checklist}>
                  {complexityChecks.map(check => (
                    <View key={check.key} style={styles.checkRow}>
                      <Text style={[styles.checkMark, check.ok && styles.checkMarkOk]}>
                        {check.ok ? '✓' : '○'}
                      </Text>
                      <Text style={[styles.checkLabel, check.ok && styles.checkLabelOk]}>
                        {check.label}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {passwordPassed && (
                <Text style={styles.complexityPassed}>✓ Password complexity passed</Text>
              )}
            </View>

            <View>
              <Text style={styles.label}>Confirm Password</Text>
              <View style={styles.passwordWrapper}>
                <TextInput style={[styles.input, styles.passwordInput]} value={confirmPassword} onChangeText={setConfirmPassword}
                  placeholder="Re-enter your password" placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false}
                  testID="register-confirm-password" />
              </View>
              {confirmPassword !== '' && passwordTouched && !confirmMatches && (
                <Text style={styles.fieldError}>Passwords do not match</Text>
              )}
              {confirmMatches && (
                <Text style={styles.matchOk}>✓ Passwords match</Text>
              )}
            </View>

            <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]}
              onPress={handleSetupCredentials} disabled={loading} activeOpacity={0.8}>
              {loading ? <ActivityIndicator color={colors.onAccent} size="small" /> :
                <Text style={styles.buttonText}>Create Account</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={startOver} activeOpacity={0.7}>
              <Text style={[styles.link, styles.linkMuted]}>Start over</Text>
            </TouchableOpacity>
          </>
        );

      case 'done':
        return (
          <View style={styles.doneContainer}>
            <Text style={styles.doneIcon}>✅</Text>
            <Text style={styles.title}>Account Created!</Text>
            <Text style={styles.subtitle}>Welcome to PayGuard</Text>
            <TouchableOpacity style={[styles.button]}
              onPress={() => navigation.navigate('Login')} activeOpacity={0.8}>
              <Text style={styles.buttonText}>Go to Login</Text>
            </TouchableOpacity>
          </View>
        );
    }
  };

  if (!contractAccepted) return null;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.brand}>
          <Text style={styles.brandName}>payguard</Text>
        </View>

        {error && <View style={styles.alert}><Text style={styles.alertText}>{error}</Text></View>}

        <View style={styles.form}>
          {renderStep()}
        </View>

        {step !== 'done' && (
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.link}>Already have an account? Sign in</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  scroll: {flexGrow: 1, justifyContent: 'center', padding: Spacing.xl},
  brand: {alignItems: 'center', marginBottom: Spacing['3xl']},
  brandName: {fontSize: FontSize['4xl'], color: Colors.accent, letterSpacing: 0.5, fontFamily: FontFamily.brand},
  title: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, marginBottom: 4},
  subtitle: {fontSize: FontSize.md, color: colors.textSecondary, marginBottom: Spacing.lg},
  alert: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.lg, borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)'},
  alertText: {color: Colors.danger, fontSize: FontSize.md, fontWeight: '500'},
  form: {gap: Spacing.lg},
  label: {fontSize: FontSize.md, fontWeight: '500', color: colors.text, marginBottom: 4},
  input: {backgroundColor: colors.inputBg, borderWidth: 1.5, borderColor: colors.inputBorder,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text,
    fontSize: FontSize.lg, minHeight: 48},
  hint: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 4},
  fieldError: {fontSize: FontSize.xs, color: Colors.danger, marginTop: Spacing.sm},
  passwordWrapper: {flexDirection: 'row', alignItems: 'center'},
  passwordInput: {flex: 1, paddingRight: 44},
  eyeToggle: {position: 'absolute', right: Spacing.md, padding: Spacing.xs,
    alignItems: 'center', justifyContent: 'center'},
  checklist: {marginTop: Spacing.sm, gap: Spacing.xs},
  checkRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  checkMark: {fontSize: FontSize.xs, color: colors.textMuted, width: 14},
  checkMarkOk: {color: Colors.success},
  checkLabel: {fontSize: FontSize.xs, color: colors.textMuted},
  checkLabelOk: {color: Colors.success},
  complexityPassed: {fontSize: FontSize.xs, color: Colors.success, fontWeight: '700', marginTop: Spacing.sm},
  matchOk: {fontSize: FontSize.xs, color: Colors.success, fontWeight: '700', marginTop: Spacing.sm},
  consentHint: {fontSize: FontSize.xs, color: colors.textMuted, textAlign: 'center', marginTop: -6},
  consentBox: {flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.md, padding: Spacing.md},
  checkbox: {width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', marginTop: 1},
  checkboxChecked: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  checkboxMark: {color: colors.onAccent, fontSize: FontSize.sm, fontWeight: '800'},
  consentText: {flex: 1, fontSize: FontSize.xs, color: colors.textSecondary, lineHeight: 17},
  confirmCard: {flexDirection: 'row', alignItems: 'center', gap: Spacing.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.lg},
  confirmPhoto: {width: 72, height: 72, borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceHover},
  confirmPhotoPlaceholder: {alignItems: 'center', justifyContent: 'center'},
  confirmPhotoPlaceholderText: {color: colors.textMuted, fontSize: FontSize.xs},
  confirmInfo: {flex: 1},
  confirmName: {fontSize: FontSize.lg, fontWeight: '700', color: colors.text, letterSpacing: 0.5},
  confirmSub: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 4},
  confirmActions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md},
  confirmBtn: {flex: 1},
  buttonSecondary: {backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.border},
  buttonSecondaryText: {color: colors.text, fontWeight: '700', fontSize: FontSize.xl, textAlign: 'center'},
  button: {backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', minHeight: 48, justifyContent: 'center', marginTop: Spacing.sm,
  },
  buttonDisabled: {opacity: 0.5},
  buttonText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.xl, textAlign: 'center'},
  doneContainer: {alignItems: 'center', paddingVertical: Spacing['2xl']},
  doneIcon: {fontSize: 48, marginBottom: Spacing.lg},
  link: {color: Colors.accent, textAlign: 'center', marginTop: Spacing.xl, fontWeight: '500'},
  linkMuted: {color: colors.textMuted},
});
