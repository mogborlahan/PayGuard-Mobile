import React from 'react';
import {View, ActivityIndicator, Text, StyleSheet} from 'react-native';
import {Colors, Spacing, FontSize} from '../theme';

interface Props {
  message?: string;
  size?: 'small' | 'large';
}

export default function LoadingSpinner({message, size = 'large'}: Props) {
  return (
    <View style={styles.container}>
      <ActivityIndicator size={size} color={Colors.accent} />
      {message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing['3xl'],
  },
  message: {
    color: Colors.light.textSecondary,
    fontSize: FontSize.md,
    marginTop: Spacing.lg,
  },
});
