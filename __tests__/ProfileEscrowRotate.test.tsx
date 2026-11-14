/**
 * @format
 *
 * The Escrow ID card and the rotation flow it starts.
 *
 * 1. Rotating is a three-step modal — the revocation warning, the step-up explainer, then code
 *    entry — so nobody can reach "Verify Code" without first being told what rotating revokes
 *    and that a step-up is coming. The explanation used to sit on the page, unread.
 * 2. The code prompt names the masked destinations, built from the signed-in user: the step-up
 *    response reports the channels it used ("email, sms"), never a masked address. This is why the
 *    verified phone has to be applied app-wide.
 * 3. The card shows "Tap to copy" on the ID's own line and no longer carries the buyer/seller
 *    caption.
 * 4. The Security-actions "Step-Up Authentication" link opens the same code-entry UI, and
 *    verifying through it only proves identity — it must never rotate credentials.
 *
 * Every tree is unmounted: the card's outline light is an infinite Animated.loop, and a live loop
 * keeps requestAnimationFrame scheduling after the test ends (jest then reports "environment torn
 * down" and never exits).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text, TextInput} from 'react-native';
import ProfileScreen from '../src/screens/settings/ProfileScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

const mockGetStatus = jest.fn();
const mockGetMyTrustScore = jest.fn();
const mockStepUpInitiate = jest.fn();
const mockStepUpVerify = jest.fn();
const mockRotateCredentials = jest.fn();

jest.mock('../src/api/kyc', () => ({
  kycApi: {
    getStatus: () => mockGetStatus(),
    rotateCredentials: () => mockRotateCredentials(),
  },
}));
jest.mock('../src/api/trustScore', () => ({
  trustScoreApi: {getMyTrustScore: () => mockGetMyTrustScore()},
}));

const mockUser = {
  userId: 'user-1',
  email: 'emeka@example.com',
  firstName: 'Emeka',
  lastName: 'Obi',
  phone: '08012345633',
  kycEscrowId: 'ABCD12345',
  kycStatus: 'Verified',
  emailVerified: true,
};

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    changePassword: jest.fn(),
    stepUpInitiate: (...args: any[]) => mockStepUpInitiate(...args),
    stepUpVerify: (...args: any[]) => mockStepUpVerify(...args),
    verifyEmail: jest.fn(),
    refreshProfile: jest.fn().mockResolvedValue(undefined),
  }),
}));
jest.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    show: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(),
    info: jest.fn(), dismiss: jest.fn(),
  }),
}));

let currentTree: ReactTestRenderer.ReactTestRenderer | null = null;

// Call counts are asserted per test, so each one starts from a clean slate.
beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(async () => {
  if (!currentTree) return;
  const tree = currentTree;
  currentTree = null;
  ReactTestRenderer.act(() => {
    tree.unmount();
  });
  // The card's outline light reschedules every frame, so let the frame already queued at unmount
  // retire before the test environment goes away.
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  });
});

const flush = async (ms = 60) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, ms));
  });
};

async function renderProfile() {
  mockGetStatus.mockResolvedValue({
    kycStatus: 'Verified',
    escrowId: 'ABCD12345',
    bankName: 'Guaranty Trust Bank',
    bankAccountNumber: '0123456789',
  });
  mockGetMyTrustScore.mockResolvedValue({standingTier: 'Strong', recentChanges: []});

  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <ProfileScreen navigation={{navigate: jest.fn(), goBack: jest.fn()}} />
      </ThemeProvider>,
    );
  });
  await flush(120);
  currentTree = tree;
  return tree;
}

/** Flatten a Text node's children (JSX interpolation splits one sentence into several children). */
function flatten(node: any): string[] {
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap(flatten);
  return [];
}

/** Every string the screen renders, whitespace-normalized and joined. */
function shownText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAll((n: any) => n.type === Text)
    .map((n: any) => flatten(n.props.children).join('').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

const press = (tree: ReactTestRenderer.ReactTestRenderer, testID: string) => {
  const node = tree.root.findAll((n: any) => n.props?.testID === testID)[0];
  expect(node).toBeDefined();
  ReactTestRenderer.act(() => {
    node.props.onPress();
  });
};

/** Type a code into the modal's six boxes (one hidden input owns the real value). */
const enterCode = (tree: ReactTestRenderer.ReactTestRenderer, code: string) => {
  const input = tree.root.findAll((n: any) => n.type === TextInput && n.props?.testID === 'rotate-otp')[0];
  expect(input).toBeDefined();
  ReactTestRenderer.act(() => {
    input.props.onChangeText(code);
  });
};

describe('Escrow ID card', () => {
  it('shows the ID and "Tap to copy" without the role caption', async () => {
    const tree = await renderProfile();
    const shown = shownText(tree);

    expect(shown).toContain('ABCD-1234-5');
    expect(shown).toContain('Tap to copy');
    expect(shown).not.toMatch(/One identity for buyer and seller/i);
    // The rotation explanation now lives in the modal, not under the card.
    expect(shown).not.toMatch(/revokes outstanding \(not-yet-redeemed\)/i);
  });
});

describe('Escrow ID rotation', () => {
  it('walks warning -> step-up -> six-box code entry, naming the masked destinations', async () => {
    const tree = await renderProfile();

    press(tree, 'escrow-rotate');
    expect(shownText(tree)).toContain('Rotate Credentials');
    expect(shownText(tree)).toMatch(
      /Rotating the escrow credentials revokes outstanding \(not-yet-redeemed\) escrow links you created\. Historical transactions are unaffected\. Your Escrow ID stays the same\./,
    );

    press(tree, 'rotate-warning-proceed');
    expect(shownText(tree)).toMatch(
      /To rotate your escrow credentials, we need to verify your identity with a step-up auth\. Your Escrow ID will not change\. An OTP will be sent to your email and phone\./,
    );

    mockStepUpInitiate.mockResolvedValue({stepUpToken: 'token', sentTo: '', channel: 'email, sms'});
    await ReactTestRenderer.act(async () => {
      press(tree, 'rotate-proceed');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await flush(30);

    expect(mockStepUpInitiate).toHaveBeenCalledTimes(1);
    expect(shownText(tree)).toContain(
      'Enter the 6-digit verification code sent to 0***33 or e***a@***.com',
    );
    // Six digit boxes, ending at index 5 (findAll also matches the box's host node).
    expect(
      tree.root.findAll((n: any) => n.props?.testID === 'rotate-otp-box-5').length,
    ).toBeGreaterThan(0);
    expect(tree.root.findAll((n: any) => n.props?.testID === 'rotate-otp-box-6')).toHaveLength(0);

    // Verifying a rotation does rotate the credential.
    enterCode(tree, '123456');
    mockStepUpVerify.mockResolvedValue(null);
    await ReactTestRenderer.act(async () => {
      press(tree, 'rotate-verify');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await flush(30);

    expect(mockStepUpVerify).toHaveBeenCalledWith('token', '123456');
    expect(mockRotateCredentials).toHaveBeenCalledTimes(1);
  });

  it('cancels out of the flow from the first step', async () => {
    const tree = await renderProfile();

    press(tree, 'escrow-rotate');
    expect(shownText(tree)).toMatch(/Step 1 of 3/);

    press(tree, 'rotate-warning-cancel');
    expect(shownText(tree)).not.toMatch(/Step 1 of 3/);
  });
});

describe('Standalone step-up', () => {
  it('opens the code entry without the rotation warning and does not rotate credentials', async () => {
    const tree = await renderProfile();

    press(tree, 'step-up-authentication');
    // Two beats, not three: the revocation warning belongs to rotating only.
    expect(shownText(tree)).toMatch(/Step 1 of 2/);
    expect(shownText(tree)).not.toMatch(/revokes outstanding \(not-yet-redeemed\)/i);

    mockStepUpInitiate.mockResolvedValue({stepUpToken: 'token', sentTo: '', channel: 'email, sms'});
    await ReactTestRenderer.act(async () => {
      press(tree, 'rotate-proceed');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await flush(30);

    expect(shownText(tree)).toMatch(/Step 2 of 2/);
    expect(tree.root.findAll((n: any) => n.props?.testID === 'rotate-otp-box-5').length).toBeGreaterThan(0);

    // Verify through the plain step-up: identity is confirmed, the credential is left alone.
    enterCode(tree, '123456');
    mockStepUpVerify.mockResolvedValue(null);
    await ReactTestRenderer.act(async () => {
      press(tree, 'rotate-verify');
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    await flush(30);

    expect(mockStepUpVerify).toHaveBeenCalledTimes(1);
    expect(mockRotateCredentials).not.toHaveBeenCalled();
    expect(shownText(tree)).not.toMatch(/Step 2 of 2/);
  });
});
