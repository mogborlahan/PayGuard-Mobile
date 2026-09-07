import React from 'react';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAuth} from '../context/AuthContext';
import {Icons} from '../icons';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

export default function NotFoundScreen({navigation}: any) {
  const {isLoggedIn} = useAuth();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);

  const handleGoHome = () => {
    if (isLoggedIn) {
      navigation.navigate('Main');
    } else {
      navigation.navigate('Login');
    }
  };

  // Always let the user step back to the previous screen first; only fall back
  // to Home/Login when there is nowhere to go back to.
  const handleBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else handleGoHome();
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={handleBack}
        style={[styles.backBtn, {top: insets.top + 16}]}
        hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Go back">
        <Icons.ArrowLeft size={20} color={Colors.accent} />
      </TouchableOpacity>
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

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  backBtn: {
    position: 'absolute',
    left: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceHover,
    justifyContent: 'center',
    alignItems: 'center',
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
    color: colors.text,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.md,
    color: colors.textSecondary,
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
    backgroundColor: colors.inputBorder,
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
    color: colors.onAccent,
    fontWeight: '700',
    fontSize: FontSize.xl,
  
    textAlign: 'center',},
});
