import React, {useState} from 'react';
import {TextInput, TouchableOpacity, View, StyleSheet, TextInputProps} from 'react-native';
import {Spacing, TouchSlop} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {Icons} from '../icons';

type Props = TextInputProps;

// Password field with an inline show/hide toggle. Screen-provided styling is
// applied first so the trailing 44dp padding (keeps text clear of the toggle)
// always wins, mirroring the register screen's eye toggle.
export default function PasswordInput(props: Props) {
  const [visible, setVisible] = useState(false);
  const {colors} = useTheme();

  return (
    <View style={styles.wrapper}>
      <TextInput
        {...props}
        style={[props.style, styles.input]}
        secureTextEntry={!visible}
      />
      <TouchableOpacity
        style={styles.eyeToggle}
        onPress={() => setVisible(v => !v)}
        hitSlop={TouchSlop.compact}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        activeOpacity={0.7}>
        {visible
          ? <Icons.EyeOff size={20} color={colors.textSecondary} />
          : <Icons.Eye size={20} color={colors.textSecondary} />}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {flexDirection: 'row', alignItems: 'center'},
  input: {flex: 1, paddingRight: 44},
  eyeToggle: {position: 'absolute', right: Spacing.md, padding: Spacing.xs,
    alignItems: 'center', justifyContent: 'center'},
});