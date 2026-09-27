import {useSyncExternalStore} from 'react';
import {isMockCapabilityEnabled, onMockCapabilityChange} from '../api/client';

/**
 * Whether this environment serves mock endpoints, per the server's
 * `GET /api/v1/mockcapability/status`.
 *
 * Starts `false` and only becomes `true` once the server has said so, so a screen that
 * renders before the probe resolves shows no mock controls — the fail-closed direction.
 * `App` kicks off the probe once at startup; this hook just subscribes to the result.
 *
 * Every mock surface in the app must be behind this. It is the UI half of the control:
 * the server's `[MockOnly]` filter is what actually rejects the calls.
 */
export function useMockCapability(): boolean {
  return useSyncExternalStore(onMockCapabilityChange, isMockCapabilityEnabled, () => false);
}
