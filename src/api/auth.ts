import {getApiClient} from './client';
import {
  LoginResponse,
  RegisterStep1Request,
  RegisterStep2SetEmail,
  RegisterStep3VerifyEmail,
  RegisterStep4SetupCredentials,
  RegisterResponse,
  UserInfo,
} from '../types';

export const authApi = {
  async login(login: string, password: string, deviceId?: string): Promise<LoginResponse> {
    const client = await getApiClient();
    const payload: any = {login, password};
    if (deviceId) payload.deviceId = deviceId;
    const {data} = await client.post('/api/v1/auth/login', payload);
    return data;
  },

  // Step 1: Register with NIN only — returns registrationToken
  async registerNin(req: RegisterStep1Request): Promise<RegisterResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/register', req);
    return data;
  },

  // Step 2: Set email on pending registration
  async setEmail(req: RegisterStep2SetEmail): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/set-email', req);
    return data;
  },

  // Step 3: Verify email with OTP
  async verifyEmail(req: RegisterStep3VerifyEmail): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/verify-email', req);
    return data;
  },

  // Step 4: Set phone number on pending registration — sends voice OTP
  async setPhone(req: RegisterStep4SetPhone): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/set-phone', req);
    return data;
  },

  // Step 5: Verify phone with OTP
  async verifyPhone(req: RegisterStep5VerifyPhone): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/verify-phone', req);
    return data;
  },

  // Step 6: Set username & password to complete registration — returns AuthResponse
  async setupCredentials(req: RegisterStep6SetupCredentials): Promise<LoginResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/setup-credentials', req);
    return data;
  },

  async refresh(refreshToken: string): Promise<LoginResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/refresh', {refreshToken});
    return data;
  },

  async revoke(refreshToken: string): Promise<void> {
    const client = await getApiClient();
    await client.post('/api/v1/auth/revoke', {refreshToken});
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const client = await getApiClient();
    await client.post('/api/v1/auth/change-password', {currentPassword, newPassword});
  },

  async getProfile(): Promise<UserInfo> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/auth/profile');
    return data;
  },
};
