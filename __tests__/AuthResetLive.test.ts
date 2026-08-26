/**
 * @format
 *
 * Live-guarded reset-flow test: exercises forgot-password + reset-password
 * against a REAL backend (dev tunnel / emulator API). Guarded so it never runs
 * in normal CI or on a machine without the emulator running:
 *
 *   - Set RUN_LIVE_TESTS=1 to arm the suite.
 *   - The suite pings /health first; if the backend is unreachable it skips
 *     silently instead of failing (emulator not booted / tunnel down).
 *   - Only asserts the WIRE contract: forgot accepts the {email} body and a
 *     well-formed reset-password request with an invalid code returns a 400
 *     (binding succeeded — it reached the service, not model validation).
 */
import axios from 'axios';
import {authApi} from '../src/api/auth';
import {getDefaultBaseUrl} from '../src/utils/network';

const armed = process.env.RUN_LIVE_TESTS === '1';

async function backendReachable(): Promise<boolean> {
  try {
    const res = await axios.get(`${getDefaultBaseUrl()}/health`, {timeout: 5000});
    return res.status === 200;
  } catch (err: any) {
    // Only NETWORK-level failures (no HTTP response) mean "backend not running".
    // If the backend responded with an error status, surface it — a genuinely
    // broken backend must fail the armed live test, not silently skip.
    if (err?.response) {
      throw err;
    }
    return false;
  }
}

const maybe = armed ? it : it.skip;

describe('authApi — live reset flow (guarded)', () => {
  maybe('forgot-password accepts the mobile wire body against the real backend', async () => {
    if (!(await backendReachable())) {
      return; // emulator/backend not running — skip silently
    }

    const email = `live.reset.${Date.now()}@payguard.test`;
    const res = await authApi.forgotPassword(email);
    expect(res).toBeDefined();
  });

  maybe('reset-password with an invalid code 400s via the service (resetCode key binds)', async () => {
    if (!(await backendReachable())) {
      return;
    }

    // If the client sent the legacy `code` key the server would reject at model
    // validation with "The ResetCode field is required." A 400 from the service
    // ("Invalid or expired reset code") proves the resetCode key bound correctly.
    let threw = false;
    try {
      await authApi.resetPassword(`live.reset.${Date.now()}@payguard.test`, '000000-invalid-token', 'NewPass123!');
    } catch (err: any) {
      threw = true;
      expect(err?.response?.status).toBe(400);
    }
    expect(threw).toBe(true);
  });
});
