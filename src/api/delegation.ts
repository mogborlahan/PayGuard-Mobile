import {getApiClient} from './client';
import {DelegationResult, CreateDelegationRequest} from '../types';

// Self-serve delegation surface (EscrowID_Hardening §9–§16, roadmap G-2):
// list what I granted / what I received, issue a new scoped grant, and revoke
// my own grants. High-risk scopes (USE_REPUTATION / unrestricted CREATE_ESCROW)
// require step-up — mirror the escrow release/dispute pattern and send the
// account password via X-Step-Up-Password when the user supplies it.
export const delegationApi = {
  async granted(): Promise<DelegationResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/delegations/granted');
    return data;
  },

  async received(): Promise<DelegationResult[]> {
    const client = await getApiClient();
    const {data} = await client.get('/api/v1/delegations/received');
    return data;
  },

  async create(req: CreateDelegationRequest, password?: string): Promise<DelegationResult> {
    const client = await getApiClient();
    const {data} = await client.post('/api/v1/delegations', req,
      password ? {headers: {'X-Step-Up-Password': password}} : undefined);
    return data;
  },

  async revoke(id: string): Promise<{message: string}> {
    const client = await getApiClient();
    const {data} = await client.delete(`/api/v1/delegations/${id}`);
    return data;
  },
};