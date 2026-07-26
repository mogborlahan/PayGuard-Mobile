import {getApiClient} from './client';
import {KycDocument, KycStatus} from '../types';

export const kycApi = {
  async getStatus(): Promise<KycStatus> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/kyc/status');
    return data;
  },

  async getDocuments(): Promise<KycDocument[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/kyc/documents');
    return data;
  },

  async upload(documentType: string, fileUri: string, fileName: string): Promise<void> {
    const client = await getApiClient();
    const formData = new FormData();
    formData.append('documentType', documentType);
    formData.append('file', {
      uri: fileUri,
      name: fileName,
      type: fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
    } as any);
    await client.post('/api/v1/kyc/documents/upload', formData, {
      headers: {'Content-Type': 'multipart/form-data'},
    });
  },

  async resubmit(documentId: string, documentType: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/kyc/documents/${documentId}/resubmit`, {documentType});
  },
};
