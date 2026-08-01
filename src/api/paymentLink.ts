import {getApiClient} from './client';
import {
  PaymentLinkResult,
  FeePreview,
  CreatePaymentLinkRequest,
} from '../types';

export const paymentLinkApi = {
  async list(): Promise<PaymentLinkResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/payment-links');
    return data;
  },

  async get(id: string): Promise<PaymentLinkResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/payment-links/${id}`);
    return data;
  },

  async create(req: CreatePaymentLinkRequest): Promise<PaymentLinkResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/payment-links', req);
    return data;
  },

  async delete(id: string): Promise<void> {
    const client = await getApiClient();
    await client.delete(`/api/v1/payment-links/${id}`);
  },

  async getAnalytics(): Promise<{
    totalLinks: number;
    activeLinks: number;
    totalViews: number;
    conversionRate: number;
  }> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/payment-links/analytics');
    return data;
  },

  async getByToken(token: string): Promise<PaymentLinkResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/payment-links/${token}`);
    return data;
  },

  async redeem(token: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/payment-links/${token}/redeem`);
    return data;
  },

  async decline(token: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/payment-links/${token}/decline`);
    return data;
  },

  async getFeePreview(amount: number, currency: string = 'NGN'): Promise<FeePreview> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/payment-links/fee-preview', {
      params: {amount, currency},
    });
    return data;
  },
};
