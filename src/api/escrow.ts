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

  ///**
  // * Trigger an outbound IVR call to the rider for dispatch confirmation.
  // */
  //async triggerDispatchCall(id: string): Promise<any> {
  //  const client = await getApiClient();
  //  const {data} = await client.post(`/api/delivery/${id}/trigger-dispatch-call`);
  //  return data;
  //},
  //
  ///**
  // * Initiate delivery IVR call (buyer-side).
  // */
  //async initiateDeliveryCall(id: string): Promise<any> {
  //  const client = await getApiClient();
  //  const {data} = await client.post(`/api/delivery/${id}/initiate-delivery-call`);
  //  return data;
  //},
  //
  ///**
  // * Enter mock DTMF digits for IVR verification during development.
  // */
  //async mockEnterDtmf(callSid: string, dtmfDigits: string, isDispatchLeg: boolean): Promise<any> {
  //  const client = await getApiClient();
  //  const {data} = await client.post('/api/delivery/mock-enter-dtmf', { callSid, dtmfDigits, isDispatchLeg });
  //  return data;
  //},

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
