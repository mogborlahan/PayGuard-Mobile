import React, {useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Colors, FontSize, Radius, Spacing, type ThemeTokens} from '../theme';
import {useTheme} from '../context/ThemeContext';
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
 * One-time-code entry as a row of digit boxes.
 *
 * A single invisible TextInput sits behind the boxes and owns the real value; the boxes only draw
 * it. Six separate inputs is the obvious implementation and the wrong one — it needs focus juggling
 * for typing, backspace and paste, and it breaks the platform features users actually rely on:
 * iOS/Android one-time-code autofill and SMS/email paste both target one field. Keeping one input
 * means those keep working, the numeric keypad still opens, and the boxes are pure presentation.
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
  const styles = useThemedStyles(makeStyles);
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);

  const digits = value.split('');
  // The box that will receive the next digit. Highlights wherever typing will land, not always the
  // last filled one, so a mid-string edit is readable too.
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Pressable
      style={styles.wrap}
      onPress={() => inputRef.current?.focus()}
      accessibilityRole="none">
      <View style={styles.boxes} pointerEvents="none" testID={testID ? `${testID}-boxes` : undefined}>
        {Array.from({length}).map((_, index) => {
          const char = digits[index] ?? '';
          const isActive = editable && focused && index === activeIndex && value.length < length;
          return (
            <View
              key={index}
              testID={testID ? `${testID}-box-${index}` : undefined}
              style={[styles.box, char !== '' && styles.boxFilled, isActive && styles.boxActive]}>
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
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholderTextColor={colors.textMuted}
      />
    </Pressable>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  wrap: {position: 'relative', paddingVertical: Spacing.xs},
  boxes: {flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm},
  box: {
    flex: 1,
    height: 56,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    backgroundColor: colors.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: {borderColor: Colors.accent},
  boxActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  digit: {fontSize: FontSize['3xl'], fontWeight: '700', color: colors.text},
  // Covered by the boxes above, but still focusable so the OS keyboard, autofill and paste all
  // target one real field. Zero-opacity rather than display:none — a hidden input cannot be focused.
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
