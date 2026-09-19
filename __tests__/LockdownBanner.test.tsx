/**
 * @format
 *
 * The lockdown banner used to be one-way: a 503 set it and nothing ever cleared it,
 * so an admin lifting a lockdown left the banner on screen for the rest of the session.
 * It now polls the server's lockdown status endpoint, which both raises and clears it.
 *
 * Animations are driven with fake timers so their completion callbacks run while the
 * module registry is still alive.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Animated, Text} from 'react-native';
import LockdownBanner from '../src/components/LockdownBanner';

type Status = {active: boolean; aspects: string[]; message?: string; global?: boolean};

const mockListeners = new Set<(s: Status) => void>();
const mockStatus: {current: Status} = {current: {active: false, aspects: []}};
const mockRefresh = jest.fn(async () => mockStatus.current);
const mockDismiss = jest.fn(() => {
  mockStatus.current = {active: false, aspects: []};
  mockListeners.forEach(l => l(mockStatus.current));
});

jest.mock('../src/api/client', () => ({
  get globalLockdownStatus() {
    return mockStatus.current;
  },
  onLockdownChange: (listener: (s: Status) => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
  refreshLockdownStatus: () => mockRefresh(),
  dismissLockdown: () => mockDismiss(),
  LOCKDOWN_POLL_MS: 60_000,
}));

async function mount(): Promise<ReactTestRenderer.ReactTestRenderer> {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<LockdownBanner />);
  });
  return tree;
}

/** Emits a status update and lets any resulting animation finish. */
async function emit(status: Status) {
  await ReactTestRenderer.act(async () => {
    mockStatus.current = status;
    mockListeners.forEach(l => l(status));
    jest.advanceTimersByTime(1_000);
  });
}

function bannerText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node =>
      Array.isArray(node.props.children)
        ? node.props.children.join('')
        : String(node.props.children ?? ''),
    )
    .join(' | ');
}

describe('LockdownBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockListeners.clear();
    mockStatus.current = {active: false, aspects: []};
    mockRefresh.mockClear();
    mockDismiss.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('checks the server for lockdown state on mount', async () => {
    await mount();

    expect(mockRefresh).toHaveBeenCalled();
  });

  it('stays hidden while no lockdown is reported', async () => {
    const tree = await mount();

    expect(tree.toJSON()).toBeNull();
  });

  it('is visible when the lockdown was already known before mount', async () => {
    // The startup poll can detect a lockdown before this component mounts. Setting only
    // the initial state left the fade animation at 0 — a rendered but invisible banner.
    mockStatus.current = {active: true, aspects: ['registration'], message: 'Lockdown active'};

    const timing = jest.spyOn(Animated, 'timing');
    const tree = await mount();

    expect(bannerText(tree)).toContain('System Lockdown Active');
    // Mounting must fade it in; without that the banner exists but stays at opacity 0.
    const fadeTargets = timing.mock.calls.map(call => (call[1] as {toValue: number}).toValue);
    expect(fadeTargets).toContain(1);
    timing.mockRestore();
  });

  it('appears when the server reports an active lockdown, including its aspects', async () => {
    const tree = await mount();

    await emit({active: true, aspects: ['registration'], message: 'Lockdown active: registration'});

    const text = bannerText(tree);
    expect(text).toContain('System Lockdown Active');
    expect(text).toContain('registration');
  });

  it('clears when the server reports the lockdown has been lifted', async () => {
    const tree = await mount();

    await emit({active: true, aspects: ['releases']});
    expect(bannerText(tree)).toContain('System Lockdown Active');

    await emit({active: false, aspects: []});
    expect(tree.toJSON()).toBeNull();
  });

  it('re-checks the server on its poll interval', async () => {
    await mount();
    const initialCalls = mockRefresh.mock.calls.length;

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(60_000);
    });

    expect(mockRefresh.mock.calls.length).toBeGreaterThan(initialCalls);
  });

  it('dismissing clears the shared status, not just the banner', async () => {
    const tree = await mount();
    await emit({active: true, aspects: ['registration']});

    const dismiss = tree.root.findAllByProps({accessibilityLabel: 'Dismiss lockdown banner'})[0];
    expect(dismiss).toBeDefined();

    await ReactTestRenderer.act(async () => {
      dismiss.props.onPress();
      jest.advanceTimersByTime(1_000);
    });

    // Dismissal must reach the shared status, otherwise the banner returns on remount.
    expect(mockDismiss).toHaveBeenCalled();
  });
});
