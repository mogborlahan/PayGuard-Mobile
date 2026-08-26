import React from 'react';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import {useAuth} from '../context/AuthContext';
import {Colors, Spacing, FontSize, Radius} from '../theme';

export default function NotFoundScreen({navigation}: any) {
  const {isLoggedIn} = useAuth();

  const handleGoHome = () => {
    if (isLoggedIn) {
      navigation.navigate('Main');
    } else {
      navigation.navigate('Login');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.errorCode}>404</Text>
        <Text style={styles.title}>Page Not Found</Text>
        <Text style={styles.subtitle}>
          The page you're looking for doesn't exist or has been moved.
        </Text>

        <View style={styles.illustration}>
          <Text style={styles.illustrationIcon}></Text>
          <View style={styles.illustrationLine}>
            <View style={styles.brokenLine} />
          </View>
        </View>

        <TouchableOpacity style={styles.homeBtn} onPress={handleGoHome} activeOpacity={0.8}>
          <Text style={styles.homeBtnText}>Go Home</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  content: {
    padding: Spacing['2xl'],
    alignItems: 'center',
  },
  errorCode: {
    fontSize: 72,
    fontWeight: '800',
    color: Colors.accent,
    letterSpacing: -4,
    marginBottom: Spacing.sm,
    opacity: 0.6,
  },
  title: {
    fontSize: FontSize['3xl'],
    fontWeight: '700',
    color: Colors.dark.text,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.md,
    color: Colors.dark.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing['3xl'],
    paddingHorizontal: Spacing.xl,
  },
  illustration: {
    alignItems: 'center',
    marginBottom: Spacing['3xl'],
  },
  illustrationIcon: {
    fontSize: 48,
    marginBottom: Spacing.lg,
  },
  illustrationLine: {
    width: 120,
    height: 4,
    backgroundColor: '#30363d',
    borderRadius: 2,
    overflow: 'hidden',
  },
  brokenLine: {
    width: '60%',
    height: '100%',
    backgroundColor: Colors.accent,
    borderRadius: 2,
  },
  homeBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing['5xl'],
    alignItems: 'center',
    minWidth: 200,
  
    justifyContent: 'center',},
  homeBtnText: {
    color: '#000',
    fontWeight: '700',
    fontSize: FontSize.xl,
  
    textAlign: 'center',},
});
