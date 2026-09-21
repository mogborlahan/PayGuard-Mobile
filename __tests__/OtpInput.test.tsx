/**
 * @format
 *
 * The registration OTP was a single plain text field; it is now six digit boxes.
 *
 * The boxes are drawn from one hidden TextInput rather than six inputs, which is what keeps
 * one-time-code autofill, SMS/email paste and the numeric keypad working. These tests pin that:
 * digits land in the right box, non-digits are dropped, and nothing longer than the code is
 * accepted.
 *
 * Note the lookups go through TextInput / findByProps on the host nodes: `findByProps({testID})`
 * also matches the OtpInput element itself, whose props carry every prop passed in — including
 * onChangeText — so reading the handler off it would test the parent's callback, not the input's.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {TextInput} from 'react-native';
import OtpInput from '../src/components/OtpInput';
import {ThemeProvider} from '../src/context/ThemeContext';

function render(value: string, length?: number, onChangeText = jest.fn()) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <OtpInput value={value} onChangeText={onChangeText} testID="otp" length={length} />
      </ThemeProvider>,
    );
  });
  return {tree, onChangeText};
}

const textInput = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root.findAllByType(TextInput)[0];

/** The digit Text node inside box `index`. */
function digitInBox(tree: ReactTestRenderer.ReactTestRenderer, index: number): string {
  const box = tree.root.findAll((n: any) => n.props?.testID === `otp-box-${index}`)[0];
  expect(box).toBeDefined();
  const text = box.findAllByType('Text' as any)[0];
  return (text.props.children ?? '') as string;
}

function renderedDigits(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  return Array.from({length: 6}, (_, i) => digitInBox(tree, i));
}

describe('OtpInput', () => {
  it('renders six boxes', () => {
    const {tree} = render('');
    for (let i = 0; i < 6; i++) expect(digitInBox(tree, i)).toBe('');
  });

  it('puts each digit in its own box', () => {
    const {tree} = render('123');
    expect(renderedDigits(tree)).toEqual(['1', '2', '3', '', '', '']);
  });

  it('fills a pasted code across the boxes, stripping anything that is not a digit', () => {
    const {tree, onChangeText} = render('');

    ReactTestRenderer.act(() => {
      textInput(tree).props.onChangeText(' 12-34 56 ');
    });

    expect(onChangeText).toHaveBeenCalledWith('123456');
  });

  it('refuses to accept more digits than the code length', () => {
    const {tree, onChangeText} = render('');

    ReactTestRenderer.act(() => {
      textInput(tree).props.onChangeText('1234567890');
    });

    expect(onChangeText).toHaveBeenCalledWith('123456');
  });

  it('keeps one real input so platform autofill still targets a single field', () => {
    const {tree} = render('');
    const inputs = tree.root.findAllByType(TextInput);

    expect(inputs).toHaveLength(1);
    expect(inputs[0].props.keyboardType).toBe('number-pad');
    expect(inputs[0].props.maxLength).toBe(6);
    expect(inputs[0].props.textContentType).toBe('oneTimeCode');
  });

  it('honours a custom length', () => {
    const {tree} = render('12', 4);

    expect(textInput(tree).props.maxLength).toBe(4);
    expect(digitInBox(tree, 0)).toBe('1');
    expect(digitInBox(tree, 1)).toBe('2');
    expect(digitInBox(tree, 2)).toBe('');
    expect(digitInBox(tree, 3)).toBe('');
    // Only the requested number of boxes exists.
    expect(tree.root.findAll((n: any) => n.props?.testID === 'otp-box-4')).toHaveLength(0);
  });
});
