/**
 * @format
 *
 * The mock capability flag (DD-T01) decides whether the app renders any mock surface at
 * all. The direction that matters is failure: a client that cannot determine the
 * capability must render nothing mock-related, because the alternative is offering a
 * real user one-click controls that move real escrow state.
 *
 * These tests pin that fail-closed behaviour, the publish/subscribe contract the
 * `useMockCapability` hook relies on, and the guarded MockFlowScreen entry point.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

// ── axios stub ────────────────────────────────────────────────────────────
// The capability probe is the only thing under test here, so axios is replaced wholesale
// and each case scripts exactly what the server "says".
const mockGet = jest.fn();
jest.mock('axios', () => ({
  get: (...args: any[]) => mockGet(...args),
}));

jest.mock('../src/utils/network', () => ({
  resolveApiBaseUrl: async () => 'https://api.test',
  getDefaultBaseUrl: () => 'https://api.test',
}));

import {
  fetchMockCapability,
  isMockCapabilityEnabled,
  onMockCapabilityChange,
  refreshMockCapability,
  setMockCapabilityEnabled,
} from '../src/api/client';

beforeEach(() => {
  mockGet.mockReset();
  setMockCapabilityEnabled(false);
});

describe('fetchMockCapability — fail-closed', () => {
  it('resolves true only for an explicit { enabled: true }', async () => {
    mockGet.mockResolvedValue({data: {enabled: true}});
    await expect(fetchMockCapability()).resolves.toBe(true);
  });

  it('resolves false for { enabled: false }', async () => {
    mockGet.mockResolvedValue({data: {enabled: false}});
    await expect(fetchMockCapability()).resolves.toBe(false);
  });

  // Truthy-but-not-true would enable mock surfaces on a server that never said so.
  it('resolves false when enabled is a non-boolean truthy value', async () => {
    mockGet.mockResolvedValue({data: {enabled: 'true'}});
    await expect(fetchMockCapability()).resolves.toBe(false);

    mockGet.mockResolvedValue({data: {enabled: 1}});
    await expect(fetchMockCapability()).resolves.toBe(false);
  });

  it('resolves false when the payload is not the status shape', async () => {
    for (const data of [null, undefined, 'true', 42, [], [{enabled: true}]]) {
      mockGet.mockResolvedValue({data});
      await expect(fetchMockCapability()).resolves.toBe(false);
    }
  });

  it('resolves false when the request fails or the server errors', async () => {
    mockGet.mockRejectedValue(new Error('network down'));
    await expect(fetchMockCapability()).resolves.toBe(false);

    // A 404 here must not be read as "enabled" — the whole point of the endpoint is
    // that it never 404s, so a 404 means something is wrong and the answer is no.
    mockGet.mockRejectedValue({response: {status: 404}});
    await expect(fetchMockCapability()).resolves.toBe(false);
  });

  it('probes the versioned capability route, not the gated mock routes', async () => {
    mockGet.mockResolvedValue({data: {enabled: false}});
    await fetchMockCapability();

    expect(mockGet).toHaveBeenCalledWith(
      'https://api.test/api/v1/mockcapability/status',
      expect.objectContaining({headers: expect.objectContaining({Accept: 'application/json'})}),
    );
  });
});

describe('capability state — default and publishing', () => {
  it('defaults to disabled', () => {
    expect(isMockCapabilityEnabled()).toBe(false);
  });

  it('coerces anything not exactly true to disabled', () => {
    setMockCapabilityEnabled(true);
    expect(isMockCapabilityEnabled()).toBe(true);

    setMockCapabilityEnabled('yes' as any);
    expect(isMockCapabilityEnabled()).toBe(false);

    setMockCapabilityEnabled(undefined as any);
    expect(isMockCapabilityEnabled()).toBe(false);
  });

  it('notifies subscribers on change and not on a no-op write', () => {
    const seen: boolean[] = [];
    const unsubscribe = onMockCapabilityChange(v => seen.push(v));

    setMockCapabilityEnabled(true);
    setMockCapabilityEnabled(true); // same value — must not re-notify
    setMockCapabilityEnabled(false);

    expect(seen).toEqual([true, false]);

    unsubscribe();
    setMockCapabilityEnabled(true);
    expect(seen).toEqual([true, false]);
  });

  it('refreshMockCapability publishes what it resolved', async () => {
    mockGet.mockResolvedValue({data: {enabled: true}});

    await expect(refreshMockCapability()).resolves.toBe(true);
    expect(isMockCapabilityEnabled()).toBe(true);

    mockGet.mockRejectedValue(new Error('offline'));
    await expect(refreshMockCapability()).resolves.toBe(false);
    // A failed probe must actively clear a previously-true value, not leave it stale.
    expect(isMockCapabilityEnabled()).toBe(false);
  });
});

// ── The guarded screen ────────────────────────────────────────────────────
describe('MockFlowScreen guard', () => {
  // The screen pulls the theme and a toast through providers; ThemeProvider is enough
  // here since the guard returns before the wizard (and its toast use) is reached.
  const mockCapability = {current: false};
  jest.mock('../src/hooks/useMockCapability', () => ({
    useMockCapability: () => mockCapability.current,
  }));

  // __DEV__ is a build-time global that the RN jest preset sets to true; each case
  // that cares about the release path sets it explicitly.
  const originalDev = (globalThis as any).__DEV__;

  const MockFlowScreen = require('../src/screens/MockFlowScreen').default;
  const {ThemeProvider} = require('../src/context/ThemeContext');
  const {ToastProvider} = require('../src/context/ToastContext');

  async function mount() {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <ToastProvider>
            <MockFlowScreen navigation={{goBack: jest.fn()}} />
          </ToastProvider>
        </ThemeProvider>,
      );
      await new Promise<void>(r => setTimeout(() => r(), 10));
    });
    return tree;
  }

  function textsOf(tree: ReactTestRenderer.ReactTestRenderer): string {
    const out: string[] = [];
    const walk = (node: any) => {
      if (node == null) return;
      if (typeof node === 'string') {
        out.push(node);
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node.children) node.children.forEach(walk);
    };
    walk(tree.toJSON());
    return out.join(' ');
  }

  afterEach(() => {
    mockCapability.current = false;
    (globalThis as any).__DEV__ = originalDev;
  });

  it('renders the unavailable notice, not the wizard, when capability is off', async () => {
    const tree = await mount();
    const text = textsOf(tree);

    expect(text).toContain('Mock flow unavailable');
    // None of the wizard's controls or its money-moving affordances.
    expect(text).not.toContain('Run Happy Path');
    expect(text).not.toContain('M-Fund');
    expect(text).not.toContain('M-Release');
  });

  // The RN jest preset sets __DEV__ = true, so this case pins the release path
  // explicitly rather than relying on the test environment: a release bundle must not
  // reach the wizard body even when the server advertises mock capability.
  it('does not render the wizard body in a release build, even if capability is advertised', async () => {
    mockCapability.current = true;
    (globalThis as any).__DEV__ = false;

    const tree = await mount();

    expect(textsOf(tree)).toContain('Mock flow unavailable');
    expect(textsOf(tree)).not.toContain('Run Happy Path');
  });

  it('renders the wizard in a dev build on a mock-capable server', async () => {
    mockCapability.current = true;
    (globalThis as any).__DEV__ = true;

    const tree = await mount();

    expect(textsOf(tree)).not.toContain('Mock flow unavailable');
  });
});
