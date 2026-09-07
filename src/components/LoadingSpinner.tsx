import React from 'react';
import {View, ActivityIndicator, Text, StyleSheet} from 'react-native';
import {Colors, Spacing, FontSize, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

interface Props {
  message?: string;
  size?: 'small' | 'large';
}

export default function LoadingSpinner({message, size = 'large'}: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={styles.container}
      accessible
      accessibilityLabel={message || 'Loading'}
      accessibilityRole="progressbar"
      accessibilityLiveRegion="polite"
      importantForAccessibility="yes">
      <ActivityIndicator size={size} color={Colors.accent} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      {message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing['3xl'],
  },
  message: {
    color: colors.textSecondary,
    fontSize: FontSize.md,
    marginTop: Spacing.lg,
  },
});
