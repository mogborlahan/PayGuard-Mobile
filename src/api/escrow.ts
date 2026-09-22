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

  // NOTE: the legacy /escrow/{id}/start-delivery endpoint is intentionally NOT
  // exposed — it flips a transaction to InProgress without creating a delivery
  // record or buyer PIN, which strands the flow. Sellers must use
  // /delivery/{id}/submit-dispatch (submitDispatch) instead.

  async confirmDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/confirm-delivery`);
    return data;
  },

  async release(id: string, req: ReleaseFundsRequest, password?: string): Promise<any> {
    const client = await getApiClient();
    // Release is step-up protected ([RequireStepUp] → 401 without a valid step-up);
    // send the account password via X-Step-Up-Password (the step-up alternative path).
    const {data} = await client.post(`/api/v1/escrow/${id}/release`, req,
      password ? {headers: {'X-Step-Up-Password': password}} : undefined);
    return data;
  },

  async cancel(id: string, req: CancelTransactionRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/escrow/${id}/cancel`, req);
    return data;
  },

  async dispute(id: string, password?: string, reason?: string): Promise<any> {
    const client = await getApiClient();
    // Dispute is step-up protected ([RequireStepUp] → 401 without a valid step-up);
    // send the account password via X-Step-Up-Password (the step-up alternative path).
    // The reason is what the buyer describes went wrong — it is what admins see when
    // mediating, so it must travel with the dispute, not be lost to a generic default.
    const reasonBody = reason && reason.trim() ? {reason: reason.trim()} : undefined;
    const {data} = await client.post(`/api/v1/escrow/${id}/dispute`, reasonBody,
      password ? {headers: {'X-Step-Up-Password': password}} : undefined);
    return data;
  },

  async getReceipt(id: string): Promise<PaymentReceiptResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/payments/${id}/receipt`);
    return data;
  },

  // ── Delivery Dispatch ───────────────────────────────────────────────

  // NOTE: delivery endpoints use the /api/v1/ prefix — the backend route convention
  // (VersionPrefixConvention) rewrites api/delivery → api/v1/delivery. Calling the
  // unversioned path falls through to the SPA fallback which rejects non-GET with 405.

  /**
   * Seller submits dispatch/delivery details for a funded escrow transaction.
   * Creates a delivery record with rider info and IVR split-codes.
   */
  async submitDispatch(id: string, req: SubmitDispatchRequest): Promise<DeliveryRecordDetailResult> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/submit-dispatch`, req);
    return data;
  },

  async triggerDispatchCall(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/trigger-dispatch-call`);
    return data;
  },

  /**
   * Buyer acknowledges the rider has arrived ("Rider is Here"). The backend places an
   * outbound call to the rider announcing the buyer's delivery code; the rider reads it
   * to the buyer in person, who then confirms via confirmDeliveryByPin.
   */
  async riderIsHere(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/rider-is-here`);
    return data;
  },

  /**
   * Buyer asks the system to re-call the rider and re-announce the delivery code
   * (the rider missed the first call / the buyer didn't hear the code).
   * The delivery stays in RiderArrived — this is a soft re-call, NOT a reissue.
   */
  async reAnnounceRiderCode(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/re-announce-rider-code`);
    return data;
  },

  async mockEnterDtmf(callSid: string, dtmfDigits: string, isDispatchLeg: boolean): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/delivery/mock-enter-dtmf', { callSid, dtmfDigits, isDispatchLeg });
    return data;
  },

  async stillWaiting(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/still-waiting`);
    return data;
  },

  async getDeliveryRecord(id: string): Promise<DeliveryRecordDetailResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/delivery/${id}/delivery`);
    return data;
  },

  /**
   * Two-step flow step 1 (buyer): verifies the rider-announced delivery code WITHOUT
   * completing the delivery. On success the delivery moves to DeliveryConfirmed and the
   * buyer is shown the "Package Received" button (confirmDeliveryByPin completes it).
   */
  async verifyDeliveryCode(id: string, code: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/verify-delivery-code`, { code });
    return data;
  },

  /**
   * Two-step flow step 1 (seller): the dispatch code was verified via mockEnterDtmf
   * (delivery → DispatchConfirmed); this completes the dispatch and moves the item to
   * InTransit. The "Dispatch" button is only shown after a successful verification.
   */
  async confirmDispatch(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/confirm-dispatch`);
    return data;
  },

  async confirmDeliveryByPin(id: string, pin: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/confirm-delivery`, { pin });
    return data;
  },

  async reissueDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/reissue-delivery`);
    return data;
  },

  // ── Return Flow ─────────────────────────────────────────────────────

  async getReturnRecord(id: string): Promise<ReturnRecordResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/delivery/${id}/return`);
    return data;
  },

  async submitReturnDispatch(id: string, req: SubmitReturnDispatchRequest): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/submit-return`, req);
    return data;
  },

  async confirmReturnByPin(id: string, pin: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/confirm-return`, { pin });
    return data;
  },

  async disputeReturnCondition(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/delivery/${id}/dispute-return`);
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
    const {data} = await client.post(`/api/v1/mock/${id}/fund`);
    return data;
  },

  async mockDispatch(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/dispatch`);
    return data;
  },

  async mockConfirmDelivery(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/confirm-delivery`);
    return data;
  },

  async mockRelease(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/release`);
    return data;
  },

  async mockDispute(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/dispute`, { reason: 'Mock test dispute' });
    return data;
  },

  async mockResolveDispute(id: string, inFavorOf?: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/resolve-dispute`, { inFavorOf: inFavorOf || 'buyer' });
    return data;
  },

  async mockReturn(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/return`);
    return data;
  },

  async mockRefund(id: string): Promise<any> {
    const client = await getApiClient();
    const {data} = await client.post(`/api/v1/mock/${id}/refund`);
    return data;
  },

  // ── Resolve Escrow ID (from .RN integration) ───────────────────────

  /**
   * Resolve an Escrow ID to a user's verified identity (§2.1, §3.3, §8).
   * Returns { id, firstName, lastName, username, trustBand, trustScore }.
   * The public-facing reference is now the user's self-chosen username — the
   * escrow-provider identity (escrowId input) is NOT surfaced to the caller.
   * NOTE: `id` is the buyer's INTERNAL GUID (UserId), NOT the public Escrow ID.
   */
  async resolveEscrowId(escrowId: string): Promise<{
    id: string;
    firstName: string;
    lastName: string;
    username: string;
    trustBand: string;
    trustScore: number;
  }> {
    const client = await getApiClient();
    const clean = escrowId.replace(/-/g, '').trim();
    const {data} = await client.get(`/api/v1/escrow/resolve/${clean}`);
    return data;
  },
};
