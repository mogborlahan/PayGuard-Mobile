import {normalizeError, toOneLine} from '../src/services/errorReporter';

describe('toOneLine', () => {
  it('collapses newlines, tabs and repeated spaces into a single line', () => {
    expect(toOneLine('Line one\r\nLine two')).toBe('Line one Line two');
    expect(toOneLine('a\tb')).toBe('a b');
    expect(toOneLine('a   b\n\nc')).toBe('a b c');
    expect(toOneLine('  padded  ')).toBe('padded');
  });

  it('truncates long messages and appends "..."', () => {
    const long = 'x'.repeat(3000);
    const result = toOneLine(long);
    expect(result.length).toBeLessThanOrEqual(2000);
    expect(result.endsWith('...')).toBe(true);
  });

  it('leaves short messages untouched', () => {
    expect(toOneLine('short message')).toBe('short message');
  });
});

describe('normalizeError', () => {
  it('extracts message and stack from an Error', () => {
    const error = new Error('Something broke');
    error.stack = 'at App.tsx:10:5';
    const {message, stack} = normalizeError(error);
    expect(message).toBe('Something broke');
    expect(stack).toBe('at App.tsx:10:5');
  });

  it('handles plain strings', () => {
    expect(normalizeError('plain failure').message).toBe('plain failure');
  });

  it('serializes unknown shapes', () => {
    const {message} = normalizeError({code: 42});
    expect(message).toContain('42');
  });
});