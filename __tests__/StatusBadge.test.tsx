import React from 'react';
import renderer from 'react-test-renderer';
import {Text} from 'react-native';
import StatusBadge from '../src/components/StatusBadge';
import {ThemeProvider} from '../src/context/ThemeContext';

// The SVG icon components render as null hosts in the test renderer, which
// collapses the serialized tree — mock them out so the badge's Text is reachable.
jest.mock('../src/icons', () => {
  const NullIcon = () => null;
  return {Icons: new Proxy({}, {get: () => NullIcon})};
});

function badgeText(status?: string | null): string {
  let tree: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <ThemeProvider>
        <StatusBadge status={status} />
      </ThemeProvider>,
    );
  });
  return tree!.root
    .findAllByType(Text)
    .map(t => t.props.children)
    .join(' ');
}

describe('StatusBadge', () => {
  it('humanizes camelCase status keys', () => {
    expect(badgeText('AwaitingFunding')).toContain('Awaiting Funding');
  });

  it('renders unknown statuses with a neutral chip (no crash)', () => {
    expect(badgeText('Whatever')).toContain('Whatever');
  });

  // Regression: undefined status used to crash at humanize()->status.replace()
  // (StatusBadge.tsx:15), which blanked the whole screen in both buyer and
  // seller detail views when a status-less payload reached the component.
  it('renders Unknown for undefined status without crashing', () => {
    expect(badgeText(undefined)).toContain('Unknown');
  });

  it('renders Unknown for null status without crashing', () => {
    expect(badgeText(null)).toContain('Unknown');
  });

  it('renders Unknown for an empty status without crashing', () => {
    expect(badgeText('')).toContain('Unknown');
  });
});
