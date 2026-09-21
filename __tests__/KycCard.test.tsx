/**
 * @format
 *
 * KYC screen card tests.
 *
 * 1. The trust-standing badge is pinned in the top-right corner of the status card and the text
 *    column reserves room for it. As flex siblings the longest description ("Some verifications
 *    rejected. Please resubmit.") took the width it wanted and the badge ended up drawn over the
 *    text. The badge must therefore always be a descendant of the status card, for every status.
 * 2. The BVN card tells the user what to do and nothing else: no third-party verification provider
 *    (our supplier, not their concern, and a name worth attacking) and no internal scoring points.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import KycScreen from '../src/screens/kyc/KycScreen';
import {ThemeProvider} from '../src/context/ThemeContext';

const mockGetStatus = jest.fn();

jest.mock('../src/api/kyc', () => ({
  kycApi: {
    getStatus: () => mockGetStatus(),
    verifyBvn: jest.fn(),
    verifyBvnWithFace: jest.fn(),
    setBankAccount: jest.fn(),
  },
}));

const mockAuth = {refreshProfile: jest.fn().mockResolvedValue(undefined), user: null};
const mockNotice = {
  info: jest.fn(),
  success: jest.fn(),
  error: jest.fn(),
  confirm: jest.fn(),
  close: jest.fn(),
};

jest.mock('../src/context/AuthContext', () => ({useAuth: () => mockAuth}));
jest.mock('../src/context/NoticeContext', () => ({useNotice: () => mockNotice}));

const flush = async (ms = 60) => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, ms));
  });
};

async function renderScreen(status: Record<string, unknown>) {
  mockGetStatus.mockResolvedValue(status);
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <KycScreen navigation={{goBack: jest.fn(), navigate: jest.fn()}} />
      </ThemeProvider>,
    );
  });
  await flush(120);
  return tree;
}

function textsOf(tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root
    .findAll((n: any) => n.type === Text && typeof n.props.children === 'string')
    .map((n: any) => n.props.children as string);
}

describe('KYC status card', () => {
  const statuses = [
    {kycStatus: 'Incomplete', trustScore: 10, expectedTier: 'Developing'},
    {kycStatus: 'Pending', trustScore: 20, expectedTier: 'Fair'},
    {kycStatus: 'Rejected', trustScore: 30, expectedTier: 'Good'},
    {kycStatus: 'Verified', trustScore: 40, expectedTier: 'Strong'},
  ];

  it.each(statuses)(
    'keeps the trust-standing badge inside the card for $kycStatus',
    async ({kycStatus, trustScore, expectedTier}) => {
      const tree = await renderScreen({kycStatus, trustScore});

      // findAll matches both the composite and the host node for one element.
      const card = tree.root.findAll((n: any) => n.props?.testID === 'kyc-status-card');
      expect(card.length).toBeGreaterThan(0);

      // The badge label is rendered, and it lives inside the card — so it is laid out within the
      // card's padding box rather than overlapping it from outside.
      const tierInCard = card[0].findAll(
        (n: any) => n.type === Text && n.props.children === expectedTier,
      );
      expect(tierInCard.length).toBeGreaterThan(0);

      // The badge's caption travels with it, which is what makes it unambiguous.
      const captions = card[0].findAll(
        (n: any) => n.type === Text && n.props.children === 'Trust Standing',
      );
      expect(captions).toHaveLength(1);
    },
  );
});

describe('BVN card copy', () => {
  it('names neither the verification provider nor the trust points', async () => {
    const tree = await renderScreen({kycStatus: 'Incomplete', trustScore: 10});
    const texts = textsOf(tree).join('\n');

    expect(texts).not.toMatch(/Prembly/i);
    expect(texts).not.toMatch(/\+10 pts|\+5 pts/);
    expect(texts).not.toMatch(/trust score/i);
  });

  it('still tells the user what the step is for', async () => {
    const tree = await renderScreen({kycStatus: 'Incomplete', trustScore: 10});
    const texts = textsOf(tree);

    expect(texts).toContain('Verify BVN');
    expect(texts).toContain('Verify your BVN to enable bank account setup');
  });
});
