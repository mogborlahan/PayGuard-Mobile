import {getApiClient} from './client';
import {
  LoginResponse,
  RegisterStep1Request,
  RegisterStep2SetEmail,
  RegisterStep3VerifyEmail,
  RegisterStep4SetPhone,
  RegisterStep5VerifyPhone,
  RegisterStep6SetupCredentials,
  RegisterResponse,
  UserInfo,
  SwitchRoleResponse,
  StepUpInitiateResponse,
  StepUpVerifyRequest,
  ChangePasswordRequest,
  UserRole,
} from '../types';

export const authApi = {
  async login(login: string, password: string, deviceId?: string): Promise<LoginResponse> {
    const client = await getApiClient();
    const payload: any = {login, password};
    if (deviceId) payload.deviceId = deviceId;
    const {data} = await client.post('/api/v1/auth/login', payload);
    return data;
  },

  async registerNin(req: RegisterStep1Request): Promise<RegisterResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/register', req);
    return data;
  },

  async setEmail(req: RegisterStep2SetEmail): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/set-email', req);
    return data;
  },

  async verifyEmail(req: RegisterStep3VerifyEmail): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/verify-email', req);
    return data;
  },

  async setPhone(req: RegisterStep4SetPhone): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/set-phone', req);
    return data;
  },

  async verifyPhone(req: RegisterStep5VerifyPhone): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/verify-phone', req);
    return data;
  },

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
    // Normalize field names: the backend exposes the seller ID as `escrowId`
    // but the mobile UserInfo type/dashboard use `kycEscrowId`. Map it once here
    // so refreshProfile/restoreSession never leave the dashboard's KYC tile stale.
    return {
      ...data,
      kycEscrowId: data?.kycEscrowId || data?.escrowId || undefined,
      buyerEscrowId: data?.buyerEscrowId || undefined,
    };
  },

  async switchRole(role: UserRole): Promise<SwitchRoleResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/switch-role', {role});
    return data;
  },

  async forgotPassword(email: string): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/forgot-password', {email});
    return data;
  },

  async resetPassword(email: string, code: string, newPassword: string): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/reset-password', {email, code, newPassword});
    return data;
  },

  async stepUpInitiate(): Promise<StepUpInitiateResponse> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/step-up/initiate');
    return data;
  },

  async stepUpVerify(req: StepUpVerifyRequest): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/step-up/verify', req);
    return data;
  },

  async logoutAll(): Promise<{message: string; revokedCount: number}> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/auth/logout-all');
    return data;
  },
};
