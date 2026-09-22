import {getApiClient} from './client';
import {PaymentResult, VirtualAccountResult} from '../types';

/**
 * Payment gateway API — Paystack standard checkout (card/bank) and
 * BaaS dedicated virtual accounts (bank transfer into escrow).
 */
export const paymentsApi = {
  /**
   * Initializes a Paystack payment for an escrow transaction.
   * Returns an authorization URL + reference the buyer uses to pay.
   */
  async initialize(req: {
    transactionId: string;
    amount: number;
    currency: string;
    email: string;
    callbackUrl?: string;
  }): Promise<PaymentResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/payments/initialize', req);
    return data;
  },

  /**
   * Verifies a Paystack payment by reference. On success the backend
   * marks the escrow transaction Funded.
   */
  async verify(reference: string): Promise<PaymentResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/payments/verify', {reference});
    return data;
  },

  /** Returns the payment record for a transaction (must belong to caller). */
  async getByTransaction(transactionId: string): Promise<PaymentResult> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/v1/payments/${transactionId}`);
    return data;
  },

  /**
   * Assigns (or returns the existing) Paystack dedicated virtual account
   * for the authenticated buyer so they can fund escrow via bank transfer.
   */
  async assignVirtualAccount(req: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
  }): Promise<VirtualAccountResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/payments/virtual-account/assign', req);
    return data;
  },

  /** Returns the buyer's currently active virtual account, if any. */
  async getVirtualAccount(): Promise<VirtualAccountResult> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/payments/virtual-account');
    return data;
  },
};
