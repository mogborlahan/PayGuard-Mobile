import {getApiClient} from './client';

export const kycApi = {
  /**
   * Returns the detailed KYC component verification status.
   * Uses /verification-status (not /status) because it includes
   * bvnVerified, ninVerified, bankName, bankAccountNumber, escrowId,
   * trustScore, kycStatus, etc. — the /status endpoint only returns
   * { status, documents } which lacks the component flags the UI needs
   * (caused the 'stuck at BVN' bug after verifying a BVN).
   */
  async getStatus(): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/kyc/verification-status');
    // Keep the mobile contract stable even if a proxy or serializer emits a
    // different casing for KYCStatus. The web/API response is camelCase, but
    // this boundary should never let a verified account become "Incomplete".
    const kycStatus = data?.kycStatus || data?.kYCStatus || data?.KYCStatus;
    return data ? {...data, kycStatus} : data;
  },

  async getDocuments(): Promise<any[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/kyc/documents');
    return data;
  },

  async upload(documentType: string, fileUri: string, fileName: string): Promise<any> {
    const client = await getApiClient();
    const formData = new FormData();
    formData.append('file', {
      uri: fileUri,
      name: fileName,
      type: fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
    } as any);
    formData.append('documentType', documentType);
    const {data} = await client.post('/api/v1/kyc/documents/upload', formData, {
      headers: {'Content-Type': 'multipart/form-data'},
    });
    return data;
  },

  async resubmit(documentId: string, documentType: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/kyc/documents/${documentId}/resubmit`, {documentType});
    return data;
  },

  // ── NIN Verification (from .RN integration) ────────────────────────

  /** Verify NIN (basic). Returns updated KYC status. */
  async verifyNin(ninNumber: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/kyc/verify-nin', {ninNumber});
    return data;
  },

  /** Verify NIN + Face Match in a single combined call. */
  async verifyNinWithFace(ninNumber: string, selfieUrl: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/kyc/verify-nin-with-face', {ninNumber, selfieUrl});
    return data;
  },

  // ── BVN Verification ──────────────────────────────────────────────

  /** Verify BVN (basic). Returns updated KYC status. */
  async verifyBvn(bvnNumber: string): Promise<any> {
    const client = await getApiClient();
    // Explicit authorization: the UI only enables the button after the consent box is ticked.
    const {data} = await client.post('/api/v1/kyc/verify-bvn', {
      bvnNumber,
      consentToBvnVerification: true,
    });
    return data;
  },

  /** Verify BVN + Face Match in a single combined call. */
  async verifyBvnWithFace(bvnNumber: string, selfieUrl: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/kyc/verify-bvn-with-face', {
      bvnNumber,
      selfieUrl,
      consentToBvnVerification: true,
    });
    return data;
  },

  // ── Bank Account Setup ─────────────────────────────────────────────

  /** Set up payout bank account. Name must match verified BVN/NIN. */
  async setBankAccount(bankName: string, accountNumber: string, accountName?: string): Promise<any> {
    const client = await getApiClient();
    // Explicit authorization: linking a payout account is consent-gated in the UI.
    const {data} = await client.post('/api/v1/kyc/bank-account', {
      bankName,
      accountNumber,
      accountName: accountName || null,
      consentToBankVerification: true,
    });
    return data;
  },

  /** Emergency credential rotation (roadmap R-5): increments credentialVersion, revokes outstanding links. The escrow identity itself never rotates. */
  async rotateCredentials(): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/kyc/rotate-credentials');
    return data;
  },
};
