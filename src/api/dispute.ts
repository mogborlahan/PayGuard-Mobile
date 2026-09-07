import {getApiClient} from './client';
import {DisputeResult, DisputeMessage} from '../types';

export const disputeApi = {
  async list(): Promise<DisputeResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/dispute');
    return data;
  },

  async get(id: string): Promise<DisputeResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/dispute/${id}`);
    return data;
  },

  async open(transactionId: string, reason: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/dispute/${transactionId}`, {reason});
  },

  async getMessages(disputeId: string): Promise<DisputeMessage[]> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/dispute/${disputeId}/messages`);
    return data;
  },

  async addEvidence(disputeId: string, fileUrl: string, description?: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/dispute/${disputeId}/evidence`, {fileUrl, description});
  },

  async addMessage(disputeId: string, message: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/dispute/${disputeId}/messages`, {message});
  },

  async appeal(disputeId: string, notes?: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/dispute/${disputeId}/appeal`, notes ? {notes} : undefined);
  },
};
