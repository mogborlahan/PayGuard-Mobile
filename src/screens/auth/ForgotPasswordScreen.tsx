import React, {useState} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {Icons} from '../../icons';

export default function ForgotPasswordScreen({navigation}: any) {
  const {forgotPassword} = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!email.trim()) { toast.show('Enter your email address', 'warning'); return; }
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
          <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('ResetPassword', {email})} activeOpacity={0.8}>
            <Text style={styles.buttonText}>Enter Reset Code</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setSent(false); setEmail(''); }}>
            <Text style={styles.link}>Send to a different email</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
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
            placeholderTextColor={Colors.dark.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]} onPress={handleSend} disabled={loading} activeOpacity={0.8}>
            {loading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.buttonText}>Send Reset Code</Text>}
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.link}>Back to Sign In</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  scroll: {flexGrow: 1, justifyContent: 'center', padding: Spacing.xl},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg},
  brand: {alignItems: 'center', marginBottom: Spacing['3xl']},
  title: {fontSize: 28, fontWeight: '700', color: Colors.accent, letterSpacing: -0.5},
  subtitle: {fontSize: FontSize.md, color: Colors.dark.textSecondary, marginTop: 8, textAlign: 'center'},
  form: {gap: Spacing.lg},
  label: {fontSize: FontSize.md, fontWeight: '500', color: Colors.dark.text},
  input: {
    backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3',
    fontSize: FontSize.lg, minHeight: 48,
  },
  button: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', minHeight: 48,
    justifyContent: 'center', marginTop: Spacing.sm,
  },
  buttonDisabled: {opacity: 0.5},
  buttonText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
  link: {color: Colors.accent, textAlign: 'center', marginTop: Spacing.xl, fontWeight: '500'},
  sentContainer: {flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl, backgroundColor: '#000'},
  sentIcon: {fontSize: 48, color: Colors.success, marginBottom: Spacing.lg},
  sentTitle: {fontSize: 24, fontWeight: '700', color: Colors.dark.text, marginBottom: Spacing.md},
  sentMessage: {fontSize: FontSize.md, color: Colors.dark.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: Spacing.xl},
});
