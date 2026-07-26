import {getApiClient} from './client';
import {WalletResult, WalletTransaction} from '../types';

export const walletApi = {
  async getBalance(): Promise<WalletResult> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/wallet/balance');
    return data;
  },

  async getTransactions(page: number = 1, pageSize: number = 20): Promise<WalletTransaction[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/wallet/transactions', {
      params: {page, pageSize},
    });
    return data;
  },

  async transfer(recipientEmail: string, amount: number, currency: string = 'NGN'): Promise<void> {
    const client = await getApiClient();
    await client.post('/api/v1/wallet/transfer', {recipientEmail, amount, currency});
  },

  async withdraw(amount: number): Promise<void> {
    const client = await getApiClient();
    await client.post('/api/v1/wallet/withdraw', {amount});
  },
};
