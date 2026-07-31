import {getApiClient} from './client';
import {
  TransactionResult,
  TransactionDetail,
  CreateTransactionRequest,
  CancelTransactionRequest,
  ReleaseFundsRequest,
  PaymentReceiptResult,
  SubmitDispatchRequest,
  DeliveryRecordDetailResult,
  ReturnRecordResult,
  SubmitReturnDispatchRequest,
} from '../types';

export const escrowApi = {
  async list(params?: {role?: 'buyer' | 'seller'; page?: number; pageSize?: number; status?: string}): Promise<TransactionResult[]> {
    const client = await getApiClient();
    let endpoint = '/api/v1/escrow';
    const query: any = {};
    if (params?.role) {
      endpoint = params.role === 'buyer' ? '/api/v1/escrow/buyer-transactions' : '/api/v1/escrow/seller-transactions';
    }
    if (params?.page) query.page = params.page;
    if (params?.pageSize) query.pageSize = params.pageSize;
    if (params?.status) query.status = params.status;
    const {data} = await client.get(endpoint, {params: query});
    return data;
  },

  async getDetail(id: string): Promise<TransactionDetail> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/escrow/${id}`);
    return data;
  },

  async create(req: CreateTransactionRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/escrow', req);
    return data;
  },

  async fund(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/fund`);
    return data;
  },

  async startDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/start-delivery`);
    return data;
  },

  async confirmDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/confirm-delivery`);
    return data;
  },

  async release(id: string, req: ReleaseFundsRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/release`, req);
    return data;
  },

  async cancel(id: string, req: CancelTransactionRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/cancel`, req);
    return data;
  },

  async dispute(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/dispute`);
    return data;
  },

  async getReceipt(id: string): Promise<PaymentReceiptResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/payments/${id}/receipt`);
    return data;
  },

  // ── Delivery Dispatch ───────────────────────────────────────────────

  /**
   * Seller submits dispatch/delivery details for a funded escrow transaction.
   * Creates a delivery record with rider info and IVR split-codes.
   */
  async submitDispatch(id: string, req: SubmitDispatchRequest): Promise<DeliveryRecordDetailResult> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/submit-dispatch`, req);
    return data;
  },

  async triggerDispatchCall(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/trigger-dispatch-call`);
    return data;
  },

  async initiateDeliveryCall(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/initiate-delivery-call`);
    return data;
  },

  async mockEnterDtmf(callSid: string, dtmfDigits: string, isDispatchLeg: boolean): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/delivery/mock-enter-dtmf', { callSid, dtmfDigits, isDispatchLeg });
    return data;
  },

  async stillWaiting(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/still-waiting`);
    return data;
  },

  async getDeliveryRecord(id: string): Promise<DeliveryRecordDetailResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/delivery/${id}/delivery`);
    return data;
  },

  async confirmDeliveryByPin(id: string, pin: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/confirm-delivery`, { pin });
    return data;
  },

  async reissueDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/reissue-delivery`);
    return data;
  },

  // ── Return Flow ─────────────────────────────────────────────────────

  async getReturnRecord(id: string): Promise<ReturnRecordResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/delivery/${id}/return`);
    return data;
  },

  async submitReturnDispatch(id: string, req: SubmitReturnDispatchRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/submit-return`, req);
    return data;
  },

  async confirmReturnByPin(id: string, pin: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/confirm-return`, { pin });
    return data;
  },

  async disputeReturnCondition(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/delivery/${id}/dispute-return`);
    return data;
  },

  // ── Mock Flow Endpoints (single-click testing) ────────────────────

  async mockCreate(amount: number = 50000, currency: string = 'NGN', description: string = 'Mock E2E test'): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/mock/create', { amount, currency, description });
    return data;
  },

  async mockFund(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/fund`);
    return data;
  },

  async mockDispatch(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/dispatch`);
    return data;
  },

  async mockConfirmDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/confirm-delivery`);
    return data;
  },

  async mockRelease(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/release`);
    return data;
  },

  async mockDispute(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/dispute`, { reason: 'Mock test dispute' });
    return data;
  },

  async mockResolveDispute(id: string, inFavorOf?: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/resolve-dispute`, { inFavorOf: inFavorOf || 'buyer' });
    return data;
  },

  async mockReturn(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/return`);
    return data;
  },

  async mockRefund(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/mock/${id}/refund`);
    return data;
  },

  // ── Resolve Escrow ID (from .RN integration) ───────────────────────

  /**
   * Resolve an Escrow ID to a user's verified identity.
   * Returns { id, firstName, lastName, trustBand, trustScore }
   */
  async resolveEscrowId(escrowId: string): Promise<{
    id: string;
    firstName: string;
    lastName: string;
    trustBand: string;
    trustScore: number;
  }> {
    const client = await getApiClient();
    const clean = escrowId.replace(/-/g, '').trim();
    const {data} = await client.get(`/api/v1/escrow/resolve/${clean}`);
    return data;
  },
};
