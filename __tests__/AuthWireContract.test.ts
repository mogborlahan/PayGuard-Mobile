/**
 * @format
 *
 * Auth wire-contract tests: verifies the EXACT HTTP payloads the mobile client
 * posts for the registration + password-reset endpoints. The backend DTOs bind
 * camelCase by name (see RegistrationWireContractTests / PasswordResetWireContractTests
 * in the .NET Identity suite); if a key here drifts from the C# record property,
 * the server silently 400s. The historical precedent: reset sent `code` instead of
 * `resetCode` and mobile reset was broken with no compiler error anywhere.
 */
import {getApiClient} from '../src/api/client';
import {authApi} from '../src/api/auth';

jest.mock('../src/api/client', () => ({
  getApiClient: jest.fn(),
  resetApiClient: jest.fn(),
}));

// post must resolve {data} — authApi destructures it immediately.
const mockClient = {
  post: jest.fn().mockResolvedValue({data: {}}),
};

(getApiClient as jest.Mock).mockResolvedValue(mockClient);

describe('authApi — registration wire contract', () => {
  beforeEach(() => jest.clearAllMocks());

  it('registerNin posts {nin, deviceId, consentToNinVerification}', async () => {
    await authApi.registerNin({
      nin: '91234567891',
      deviceId: 'device-1',
      consentToNinVerification: true,
    });

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/register', {
      nin: '91234567891',
      deviceId: 'device-1',
      consentToNinVerification: true,
    });
  });

  it('setEmail posts {registrationToken, email}', async () => {
    await authApi.setEmail({registrationToken: 'tok-1', email: 'user@example.com'});

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/set-email', {
      registrationToken: 'tok-1',
      email: 'user@example.com',
    });
  });

  it('verifyEmail posts {email, otp}', async () => {
    await authApi.verifyEmail({email: 'user@example.com', otp: '123456'});

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/verify-email', {
      email: 'user@example.com',
      otp: '123456',
    });
  });

  it('setPhone posts {registrationToken, phone}', async () => {
    await authApi.setPhone({registrationToken: 'tok-1', phone: '+2348012345678'});

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/set-phone', {
      registrationToken: 'tok-1',
      phone: '+2348012345678',
    });
  });

  it('verifyPhone posts {phone, otp}', async () => {
    await authApi.verifyPhone({phone: '+2348012345678', otp: '123456'});

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/verify-phone', {
      phone: '+2348012345678',
      otp: '123456',
    });
  });

  it('setupCredentials posts {registrationToken, username, password}', async () => {
    await authApi.setupCredentials({
      registrationToken: 'tok-1',
      username: 'johndoe',
      password: 'NewPass123!',
    });

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/setup-credentials', {
      registrationToken: 'tok-1',
      username: 'johndoe',
      password: 'NewPass123!',
    });
  });
});

describe('authApi — reset wire contract (the resetCode regression)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('forgotPassword posts {email} only', async () => {
    await authApi.forgotPassword('user@example.com');

    expect(mockClient.post).toHaveBeenCalledWith('/api/v1/auth/forgot-password', {
      email: 'user@example.com',
    });
  });

  it('resetPassword posts {email, resetCode, newPassword} — never the legacy `code` key', async () => {
    await authApi.resetPassword('user@example.com', 'CFDJ8-long-token', 'NewPass123!');

    const [, body] = mockClient.post.mock.calls[0];
    expect(body).toEqual({
      email: 'user@example.com',
      resetCode: 'CFDJ8-long-token',
      newPassword: 'NewPass123!',
    });
    // The key that silently 400'd mobile reset must never come back.
    expect(body).not.toHaveProperty('code');
  });
});
