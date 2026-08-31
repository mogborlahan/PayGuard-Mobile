import {API_BASE_URL, getReadinessUrl} from './network';

describe('network configuration', () => {
  it('uses a normalized configured base URL', () => {
    expect(API_BASE_URL).not.toMatch(/\/$/);
  });

  it('builds the readiness endpoint from the same base URL', () => {
    expect(getReadinessUrl()).toBe(`${API_BASE_URL}/api/health/ready`);
  });
});
