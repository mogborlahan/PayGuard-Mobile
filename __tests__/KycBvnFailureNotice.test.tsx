/**
 * @format
 *
 * The BVN failure notice, end to end through the screen.
 *
 * ErrorIcon.test.tsx proves the octagon is what the *notice* draws, but it raises the notice
 * itself — so it would still pass if KycScreen stopped reporting BVN failures, or reported them
 * through something other than the notice. On the emulator the mock identity adapter always
 * succeeds, so a real BVN failure can only be produced by breaking the network, which is not a
 * repeatable check.
 *
 * This drives the real path instead: open the BVN modal, enter a BVN, tick consent, press Verify
 * with `kycApi.verifyBvn` rejecting — the same rejection a genuine vendor error produces — and
 * assert the octagon notice is on screen. NoticeContext is deliberately NOT mocked here; the
 * point is that the screen and the notice are wired to each other.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import Svg, {Polygon} from 'react-native-svg';
import KycScreen from '../src/screens/kyc/KycScreen';
import {ThemeProvider} from '../src/context/ThemeContext';
import {Colors} from '../src/theme';
import {DEFAULT_ERROR_MESSAGE, NoticeProvider} from '../src/context/NoticeContext';

const mockGetStatus = jest.fn();
const mockVerifyBvn = jest.fn();

jest.mock('../src/api/kyc', () => ({
  kycApi: {
    getStatus: () => mockGetStatus(),
    verifyBvn: (...args: unknown[]) => mockVerifyBvn(...args),
    verifyBvnWithFace: jest.fn(),
    setBankAccount: jest.fn(),
  },
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({refreshProfile: jest.fn().mockResolvedValue(undefined), user: null}),
}));

const flush = async (ms = 60) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, ms));
  });
};

async function renderScreen() {
  mockGetStatus.mockResolvedValue({kycStatus: 'Incomplete', trustScore: 10});
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <NoticeProvider>
          <KycScreen navigation={{goBack: jest.fn(), navigate: jest.fn()}} />
        </NoticeProvider>
      </ThemeProvider>,
    );
  });
  await flush(120);
  return tree;
}

// findAll returns both the composite and the host node for one element, and only the composite
// carries the handler — so match on the pressable, not merely on the label.
const byLabel = (tree: ReactTestRenderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (n: any) =>
      n.props?.accessibilityLabel === label && typeof n.props?.onPress === 'function',
  );

const byInput = (tree: ReactTestRenderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (n: any) =>
      n.props?.accessibilityLabel === label && typeof n.props?.onChangeText === 'function',
  );

const textsOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll((n: any) => n.type === Text && typeof n.props.children === 'string')
    .map((n: any) => n.props.children as string);

describe('BVN failure surfaces the error notice', () => {
  it('renders the octagon notice when the vendor call fails', async () => {
    mockVerifyBvn.mockRejectedValue(new Error('vendor unavailable'));
    const tree = await renderScreen();

    // No failure yet — the notice is not on screen.
    expect(tree.root.findAllByType(Polygon)).toHaveLength(0);

    // Open the BVN modal from the card.
    const card = byLabel(tree, 'Verify BVN')[0];
    expect(card).toBeDefined();
    await ReactTestRenderer.act(async () => {
      card.props.onPress();
    });

    // Fill the form: an 11-digit BVN, then authorize.
    const input = byInput(tree, 'BVN, 11 digits')[0];
    expect(input).toBeDefined();
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText('22123456781');
    });

    const consent = tree.root.findAll((n: any) => n.props?.accessibilityRole === 'checkbox')[0];
    expect(consent).toBeDefined();
    await ReactTestRenderer.act(async () => {
      consent.props.onPress();
    });

    // The modal's own Verify button is the last one carrying that label (the card is the first),
    // and it is enabled now that consent is given.
    const modalButton = byLabel(tree, 'Verify BVN').slice(-1)[0];
    await ReactTestRenderer.act(async () => {
      await modalButton.props.onPress();
    });
    await flush(120);

    expect(mockVerifyBvn).toHaveBeenCalledWith('22123456781');

    // The octagon, drawn at the notice's size in the danger colour — i.e. the failure notice
    // a user actually sees, not just an icon that exists in the icon set.
    expect(
      tree.root
        .findAllByType(Svg)
        .some(svg => svg.props.width === 96 && svg.props.stroke === Colors.danger),
    ).toBe(true);

    const texts = textsOf(tree);
    expect(texts).toContain('BVN verification failed');
    expect(texts).toContain(DEFAULT_ERROR_MESSAGE);

    ReactTestRenderer.act(() => tree.unmount());
  });

  it('does not raise the failure notice when the BVN verifies', async () => {
    mockVerifyBvn.mockResolvedValue({isVerified: true});
    const tree = await renderScreen();

    const card = byLabel(tree, 'Verify BVN')[0];
    await ReactTestRenderer.act(async () => {
      card.props.onPress();
    });

    const input = byInput(tree, 'BVN, 11 digits')[0];
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText('22123456781');
    });

    const consent = tree.root.findAll((n: any) => n.props?.accessibilityRole === 'checkbox')[0];
    await ReactTestRenderer.act(async () => {
      consent.props.onPress();
    });

    const modalButton = byLabel(tree, 'Verify BVN').slice(-1)[0];
    await ReactTestRenderer.act(async () => {
      await modalButton.props.onPress();
    });
    await flush(120);

    expect(textsOf(tree)).not.toContain('BVN verification failed');

    ReactTestRenderer.act(() => tree.unmount());
  });
});
