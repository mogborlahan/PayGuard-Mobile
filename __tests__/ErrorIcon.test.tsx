/**
 * @format
 *
 * The error notice used a fractured package/box, which reads as nothing in particular — users
 * could not tell it was an error at all. It is now an octagon with an exclamation mark: the shape
 * of the road sign and the browser failure page, understood without a legend.
 *
 * Asserted structurally rather than by snapshot: the mark has to be an octagon (so it is not just
 * another circle icon) carrying a separate exclamation mark.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Polygon, Line, Path} from 'react-native-svg';
import {Icons} from '../src/icons';
import {ThemeProvider} from '../src/context/ThemeContext';

function render(node: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<ThemeProvider>{node}</ThemeProvider>);
  });
  return tree;
}

describe('error icon', () => {
  it('is an octagon with an exclamation mark', () => {
    const tree = render(<Icons.ErrorOctagon size={96} color="#ff0000" />);

    const octagon = tree.root.findAllByType(Polygon);
    expect(octagon).toHaveLength(1);
    // Eight vertices (sixteen coordinates) is what makes it read as the stop/error sign rather
    // than a warning triangle or a generic circle-with-x.
    expect((octagon[0].props.points as string).trim().split(/\s+/)).toHaveLength(16);

    // The bang: a vertical stroke and a separate dot.
    expect(tree.root.findAllByType(Line).length).toBeGreaterThan(0);
    expect(tree.root.findAllByType(Path).length).toBeGreaterThan(0);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('no longer ships the unrelatable broken-box icon', () => {
    expect((Icons as Record<string, unknown>).BrokenBox).toBeUndefined();
  });
});
