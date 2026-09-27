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
  UserRole,
  ConsentContractResponse,
} from '../types';

export const authApi = {
  async login(login: string, password: string, deviceId?: string): Promise<LoginResponse> {
    const client = await getApiClient();
    const payload: any = {login, password};
    if (deviceId) payload.deviceId = deviceId;
    const {data} = await client.post('/api/v1/auth/login', payload);
    return data;
  },

  async getCurrentConsent(): Promise<ConsentContractResponse> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/consent/current');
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
    // Normalize field names to the mobile UserInfo contract. The backend profile
    // serializes the user id as `id` (UserProfileResult.Id), but every role check
    // across the app (DashboardScreen per-transaction CTA, TransactionDetailScreen
    // buyer/seller view) compares `user.userId` against transaction buyerId/sellerId.
    // Login/refresh responses carry `userId`, but restoreSession and refreshProfile
    // build the user object from THIS response — so without this mapping a cold-start
    // or profile refresh would leave user.userId undefined and silently flip every
    // transaction to the wrong role. Map it once here; also map the seller escrow id
    // (`escrowId` -> `kycEscrowId`) so the dashboard KYC tile never goes stale.
    //
    // The profile DTO serializes the phone as `phoneNumber` (UserProfileResult.PhoneNumber) while
    // the mobile contract is `phone` — without this mapping the verified number never reached the
    // UI, so Profile showed "Not provided" and the step-up destination had nothing to mask, even
    // though the number was verified during registration.
    return {
      ...data,
      userId: data?.userId || data?.id || undefined,
      phone: data?.phone || data?.phoneNumber || undefined,
      kycEscrowId: data?.kycEscrowId || data?.escrowId || undefined,
      credentialVersion: data?.credentialVersion ?? 1,
      // The backend serializes UserProfileResult.KYCStatus as `kycStatus`, but map
      // defensively against any casing the API could emit (kYCStatus/KYCStatus) so
      // a verified user is never rendered "Incomplete" because of a field-name drift.
      kycStatus: data?.kycStatus || data?.kYCStatus || data?.KYCStatus || undefined,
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
    // The DTO binds `resetCode` (not `code`) — sending `code` silently 400s on validation.
    const {data} = await client.post('/api/v1/auth/reset-password', {email, resetCode: code, newPassword});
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

};
