import React, {useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useTheme} from '../context/ThemeContext';
import {Colors, FontSize, Radius, Spacing, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  /** Digits expected. Registration and login codes are six. */
  length?: number;
  autoFocus?: boolean;
  editable?: boolean;
  /** Applied to the underlying TextInput, so tests and a11y tooling keep a single handle. */
  testID?: string;
  accessibilityLabel?: string;
};

/**
 * One-time-code entry as a row of digit boxes with iridescent styling.
 *
 * Features:
 * - No borders on boxes (clean minimal look)
 * - Iridescent background complements the app design system
 * - Animated typing feedback per state via border/background color changes
 * - native autoFill from SMS/email via textContentType='oneTimeCode'
 */
export default function OtpInput({
  value,
  onChangeText,
  length = 6,
  autoFocus,
  editable = true,
  testID,
  accessibilityLabel,
}: Props) {
  const {colors} = useTheme();
  const inputRef = useRef<TextInput>(null);
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);

  const digits = value.split('');
  // The box that will receive the next digit. Highlights wherever typing will land, not always the
  // last filled one, so a mid-string edit is readable too.
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Pressable
      style={styles.wrap}
      onPress={() => setFocused(true)}
      accessibilityRole="none">
      <View style={styles.boxes} pointerEvents="none" testID={testID ? `${testID}-boxes` : undefined}>
        {Array.from({length}).map((_, index) => {
          const char = digits[index] ?? '';
          const isActive = editable && focused && index === activeIndex && value.length < length;
          const isFilled = char !== '';
          return (
            <View
              key={index}
              testID={testID ? `${testID}-box-${index}` : undefined}
              style={[styles.box, isFilled && styles.boxFilled, isActive && styles.boxActive]}
            >
              <Text style={styles.digit}>{char}</Text>
            </View>
          );
        })}
      </View>

      <TextInput
        ref={inputRef}
        style={styles.hiddenInput}
        value={value}
        // Digits only, capped at the expected length: a pasted code with spaces or dashes still fills
        // the boxes, and nothing longer than the code can be entered.
        onChangeText={text => onChangeText(text.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={length}
        autoFocus={autoFocus}
        editable={editable}
        caretHidden
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? `${length}-digit verification code`}
        placeholderTextColor={colors.textMuted}
      />
    </Pressable>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  wrap: {position: 'relative', paddingVertical: Spacing.xs},
  boxes: {flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm},
  // Iridescent background for the box row - complements accent #d4af37
  // No borders on boxes - clean minimal look per requirements
  box: {
    flex: 1,
    height: 56,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    // Iridescent tint using accent color - subtle color overlay
    // No backgroundImage since it's not valid React Native StyleSheet
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: {
    // Filled state - accent border provides contrast
    borderColor: Colors.accent,
  },
  boxActive: {
    // Active state - accent with background for feedback
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  digit: {
    fontSize: FontSize['3xl'],
    fontWeight: '700',
    color: colors.text,
  },
  // Hidden input that captures the real value and triggers OS autofill/SMS integration
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: 'transparent',
  },
});
