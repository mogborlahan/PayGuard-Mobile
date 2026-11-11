import React, {useEffect, useId, useRef, useState} from 'react';
import {Platform, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {useTheme} from '../context/ThemeContext';
import {Colors, FontSize, Radius, Spacing, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

type OtpStatus = 'idle' | 'error' | 'success';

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
  status?: OtpStatus;
};

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const REDUCE_MOTION = ReduceMotion.System;

/**
 * One-time-code entry as a row of borderless digit tiles over a soft iridescent
 * gold wash. One hidden TextInput keeps OS SMS/email autofill working.
 */
export default function OtpInput({
  value,
  onChangeText,
  length = 6,
  autoFocus,
  editable = true,
  testID,
  accessibilityLabel,
  status = 'idle',
}: Props) {
  const {colors} = useTheme();
  const inputRef = useRef<TextInput>(null);
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const shake = useSharedValue(0);
  const gradientId = `otp-gradient-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const digits = value.split('');
  // The box that will receive the next digit. Highlights wherever typing will land, not always the
  // last filled one, so a mid-string edit is readable too.
  const activeIndex = Math.min(value.length, length - 1);
  const isComplete = value.length === length;
  const isSuccess = status === 'success';

  useEffect(() => {
    if (status !== 'error') {
      shake.set(0);
      return;
    }
    shake.set(
      withSequence(
        withTiming(-1, {duration: 55, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
        withTiming(1, {duration: 55, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
        withTiming(-0.6, {duration: 55, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
        withTiming(0.6, {duration: 55, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
        withTiming(0, {duration: 55, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
      ),
    );
  }, [shake, status]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{translateX: shake.get() * 7}],
  }));

  return (
    <Pressable
      style={styles.wrap}
      onPress={() => {
        setFocused(true);
        inputRef.current?.focus();
      }}
      accessibilityRole="none">
      <Animated.View style={[styles.shell, shakeStyle]}>
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          pointerEvents="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={Colors.accent} stopOpacity={0.3} />
              <Stop offset="0.34" stopColor="#f7e7a1" stopOpacity={0.18} />
              <Stop offset="0.62" stopColor={Colors.escrow} stopOpacity={0.16} />
              <Stop offset="0.82" stopColor={Colors.info} stopOpacity={0.12} />
              <Stop offset="1" stopColor={Colors.accent} stopOpacity={0.26} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx={Radius.xl} fill={`url(#${gradientId})`} />
        </Svg>

        <View style={styles.boxes} pointerEvents="none" testID={testID ? `${testID}-boxes` : undefined}>
          {Array.from({length}).map((_, index) => {
            const char = digits[index] ?? '';
            const isActive = editable && focused && index === activeIndex && value.length < length;
            return (
              <OtpDigit
                key={index}
                char={char}
                isActive={isActive}
                isFilled={char !== ''}
                isComplete={isComplete}
                isSuccess={isSuccess}
                status={status}
                testID={testID ? `${testID}-box-${index}` : undefined}
              />
            );
          })}
        </View>
      </Animated.View>

      <TextInput
        ref={inputRef}
        style={styles.hiddenInput}
        value={value}
        // Digits only, capped at the expected length: a pasted code with spaces or dashes still fills
        // the boxes, and nothing longer than the code can be entered.
        onChangeText={text => onChangeText(text.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        importantForAutofill="yes"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={length}
        autoFocus={autoFocus}
        editable={editable}
        caretHidden
        contextMenuHidden
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? `${length}-digit verification code`}
        placeholderTextColor={colors.textMuted}
      />
    </Pressable>
  );
}

type DigitProps = {
  char: string;
  isActive: boolean;
  isFilled: boolean;
  isComplete: boolean;
  isSuccess: boolean;
  status: OtpStatus;
  testID?: string;
};

function OtpDigit({
  char,
  isActive,
  isFilled,
  isComplete,
  isSuccess,
  status,
  testID,
}: DigitProps) {
  const styles = useThemedStyles(makeStyles);
  const previousChar = useRef(char);
  const entrance = useSharedValue(1);
  const digitOpacity = useSharedValue(char ? 1 : 0);
  const activeScale = useSharedValue(1);
  const activeLift = useSharedValue(0);

  useEffect(() => {
    const justFilled = char !== '' && previousChar.current !== char;
    previousChar.current = char;

    if (justFilled) {
      entrance.set(0.9);
      entrance.set(
        withSequence(
          withTiming(1.07, {duration: 80, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
          withTiming(1, {duration: 120, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
        ),
      );
      digitOpacity.set(withTiming(1, {duration: 120, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}));
      return;
    }

    entrance.set(withTiming(1, {duration: 120, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}));
    digitOpacity.set(
      withTiming(char ? 1 : 0, {
        duration: char ? 120 : 80,
        easing: EASE_OUT,
        reduceMotion: REDUCE_MOTION,
      }),
    );
  }, [char, digitOpacity, entrance]);

  useEffect(() => {
    activeLift.set(
      withTiming(isActive ? -3 : 0, {duration: 150, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
    );
    activeScale.set(
      withTiming(isActive ? 1.035 : 1, {duration: 150, easing: EASE_OUT, reduceMotion: REDUCE_MOTION}),
    );
  }, [activeLift, activeScale, isActive]);

  const boxStyle = useAnimatedStyle(() => ({
    transform: [
      {translateY: activeLift.get()},
      {scale: activeScale.get() * entrance.get()},
    ],
  }));

  const digitStyle = useAnimatedStyle(() => ({
    opacity: digitOpacity.get(),
  }));

  return (
    <Animated.View
      testID={testID}
      style={[
        styles.box,
        isFilled && styles.boxFilled,
        isActive && styles.boxActive,
        (isComplete || isSuccess) && styles.boxComplete,
        status === 'error' && styles.boxError,
        boxStyle,
      ]}>
      <Animated.View style={digitStyle}>
        <Text
          style={[
            styles.digit,
            (isComplete || isSuccess) && styles.digitComplete,
            status === 'error' && styles.digitError,
          ]}>
          {char}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  wrap: {position: 'relative', paddingVertical: Spacing.xs},
  shell: {
    borderRadius: Radius.xl,
    padding: Spacing.xs,
  },
  boxes: {flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm},
  box: {
    flex: 1,
    height: 56,
    borderRadius: Radius.lg,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0 2px 8px rgba(8, 12, 24, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.06)`,
  },
  boxFilled: {
    backgroundColor: Colors.accentLight,
    boxShadow: `0 6px 18px -10px ${Colors.accent}, inset 0 1px 0 rgba(255, 255, 255, 0.12)`,
  },
  boxActive: {
    backgroundColor: Colors.accentTrack,
    boxShadow: `0 8px 24px -10px ${Colors.accent}, inset 0 1px 0 rgba(255, 255, 255, 0.16)`,
  },
  boxComplete: {
    backgroundColor: Colors.successLight,
    boxShadow: `0 6px 18px -10px ${Colors.success}, inset 0 1px 0 rgba(255, 255, 255, 0.12)`,
  },
  boxError: {
    backgroundColor: Colors.dangerLight,
    boxShadow: `0 6px 18px -10px ${Colors.danger}, inset 0 1px 0 rgba(255, 255, 255, 0.12)`,
  },
  digit: {
    fontSize: FontSize['3xl'],
    fontWeight: '700',
    color: colors.text,
  },
  digitComplete: {
    color: Colors.success,
  },
  digitError: {
    color: Colors.danger,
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
