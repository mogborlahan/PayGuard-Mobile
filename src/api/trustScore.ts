import {getApiClient} from './client';
import {
  TrustScoreSelfViewResponse,
  TrustScoreBadgeResponse,
} from '../types';

export const trustScoreApi = {
  async getMyTrustScore(): Promise<TrustScoreSelfViewResponse> {
    const client = await getApiClient();
    const {data} = await client.get('/api/trust-score/me');
    return normalizeSelfView(data);
  },

  async getUserTrustBadge(userId: string): Promise<TrustScoreBadgeResponse> {
    const client = await getApiClient();
    const {data} = await client.get(`/api/users/${userId}/trust-badge`);
    return data;
  },
};

export const scoreAppealApi = {
  async appeal(eventId: string, reason: string): Promise<void> {
    const client = await getApiClient();
    await client.post('/api/v1/trust-score/appeals', {eventId, statement: reason});
  },
};

// Normalize PascalCase from backend to camelCase for frontend
function normalizeSelfView(data: any): TrustScoreSelfViewResponse {
  return {
    experienceLevel: data.experienceLevel || data.ExperienceLevel || 'New',
    experienceLabel: data.experienceLabel || data.ExperienceLabel || 'New User',
    standingTier: data.standingTier || data.StandingTier || 'Fair',
    standingLabel: data.standingLabel || data.StandingLabel || 'Fair Standing',
    trend: data.trend || data.Trend || 'Stable',
    totalCompletedTransactions:
      data.totalCompletedTransactions ?? data.TotalCompletedTransactions ?? 0,
    factors: (data.factors || data.Factors || []).map((f: any) => ({
      type: f.type || f.Type || '',
      direction: f.direction || f.Direction || 'NEUTRAL',
      label: f.label || f.Label || '',
    })),
    recentChanges: (data.recentChanges || data.RecentChanges || []).map(
      (c: any) => ({
        date: c.date || c.Date || '',
        label: c.label || c.Label || '',
        direction: c.direction || c.Direction || 'UP',
        appealable: c.appealable ?? c.Appealable ?? false,
        eventId: c.eventId || c.EventId || '',
      }),
    ),
    appealAvailable:
      data.appealAvailable ?? data.AppealAvailable ?? false,
  };
}
