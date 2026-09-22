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
import {Text} from 'react-native';
import Svg, {Polygon, Line, Path} from 'react-native-svg';
import {Icons} from '../src/icons';
import {ThemeProvider} from '../src/context/ThemeContext';
import {Colors} from '../src/theme';
import {
  DEFAULT_ERROR_MESSAGE,
  NoticeProvider,
  useNotice,
} from '../src/context/NoticeContext';

function render(node: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<ThemeProvider>{node}</ThemeProvider>);
  });
  return tree;
}

/** Fires one notice as soon as the provider is mounted, the way a failed action would. */
function raiseNotice(raise: (notice: ReturnType<typeof useNotice>) => void) {
  function Probe() {
    const notice = useNotice();
    // `raise` is an outer-scope value (not a valid dependency) and `notice` is stable for the
    // provider's lifetime, so this fires exactly once — which is all the probe needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => raise(notice), [notice]);
    return null;
  }
  return render(
    <NoticeProvider>
      <Probe />
    </NoticeProvider>,
  );
}

const renderedText = (tree: ReactTestRenderer.ReactTestRenderer): string[] =>
  tree.root
    .findAllByType(Text)
    .flatMap(node => node.props.children)
    .filter((child): child is string => typeof child === 'string');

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

  // The icon test above proves the shape exists; this proves the *failure notice* is what renders
  // it. The two were separate before: the notice could be wired to any icon, and nothing failed.
  it('is what the error notice renders, with the friendly copy and an OK action', () => {
    const tree = raiseNotice(notice => notice.error('BVN verification failed'));

    // The octagon carries the message — a warning triangle or a bare "!" in a circle would not
    // produce a Polygon.
    expect(tree.root.findAllByType(Polygon)).toHaveLength(1);

    // Drawn at the notice's size, in the danger colour: proves the octagon on screen is the
    // failure notice's icon and not some other icon that happens to be an octagon.
    expect(
      tree.root
        .findAllByType(Svg)
        .some(svg => svg.props.width === 96 && svg.props.stroke === Colors.danger),
    ).toBe(true);

    const text = renderedText(tree);
    expect(text).toContain('BVN verification failed');
    expect(text).toContain(DEFAULT_ERROR_MESSAGE);
    expect(text).toContain('OK');

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('does not render the octagon for a success notice', () => {
    const tree = raiseNotice(notice => notice.success('BVN Verified'));
    expect(tree.root.findAllByType(Polygon)).toHaveLength(0);
    expect(renderedText(tree)).not.toContain(DEFAULT_ERROR_MESSAGE);

    ReactTestRenderer.act(() => tree.unmount());
  });
});
