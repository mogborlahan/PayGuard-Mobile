import {getApiClient} from './client';
import {
  TransactionResult,
  TransactionDetail,
  CreateTransactionRequest,
  CancelTransactionRequest,
  ReleaseFundsRequest,
  PaymentReceiptResult,
} from '../types';

export const escrowApi = {
  async list(): Promise<TransactionResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/escrow');
    return data;
  },

  async getDetail(id: string): Promise<TransactionDetail> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/escrow/${id}`);
    return data;
  },

  async create(req: CreateTransactionRequest): Promise<TransactionResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/escrow', req);
    return data;
  },

  async fund(id: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/fund`);
  },

  async startDelivery(id: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/start-delivery`);
  },

  async confirmDelivery(id: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/confirm-delivery`);
  },

  async release(id: string, req: ReleaseFundsRequest): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/release`, req);
  },

  async cancel(id: string, req: CancelTransactionRequest): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/cancel`, req);
  },

  async dispute(id: string): Promise<void> {
    const client = await getApiClient();
    await client.post(`/api/v1/escrow/${id}/dispute`);
  },

  async getReceipt(id: string): Promise<PaymentReceiptResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/payments/${id}/receipt`);
    return data;
  },
};
