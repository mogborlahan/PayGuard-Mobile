import React, {useState} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import {Icons} from '../../icons';

export default function ResetPasswordScreen({navigation, route}: any) {
  const {resetPassword} = useAuth();
  const toast = useToast();
  const email = route?.params?.email || '';
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleReset = async () => {
    if (!code.trim()) { toast.show('Enter the reset code', 'warning'); return; }
    if (!newPassword || newPassword.length < 8) { toast.show('Password must be at least 8 characters', 'warning'); return; }
    if (newPassword !== confirmPassword) { toast.show('Passwords do not match', 'warning'); return; }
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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.brand}>
          <Text style={styles.title}>Reset Password</Text>
          <Text style={styles.subtitle}>Enter the code sent to {email || 'your email'}</Text>
        </View>
        <View style={styles.form}>
          <Text style={styles.label}>Reset Code</Text>
          <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="000000" placeholderTextColor={Colors.dark.textMuted} keyboardType="number-pad" maxLength={6} />
          <Text style={styles.label}>New Password</Text>
          <TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} placeholder="Min 8 characters" placeholderTextColor={Colors.dark.textMuted} secureTextEntry />
          <Text style={styles.label}>Confirm Password</Text>
          <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" placeholderTextColor={Colors.dark.textMuted} secureTextEntry />
          <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]} onPress={handleReset} disabled={loading} activeOpacity={0.8}>
            {loading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.buttonText}>Reset Password</Text>}
          </TouchableOpacity>
        </View>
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
  buttonText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  link: {color: Colors.accent, textAlign: 'center', marginTop: Spacing.xl, fontWeight: '500'},
});
