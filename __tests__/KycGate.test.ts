/**
 * Tests for the KYC-completion gate in src/utils/kyc.ts.
 *
 * This is the decision at the heart of the dashboard gate: a buyer with
 * INCOMPLETE KYC must not be able to verify/accept a seller payment link. The
 * gate derives "KYC complete" from the profile's kycStatus OR the presence of
 * escrow IDs (minted only when BVN + payout bank account are complete).
 */
import {isKycVerified, kycDisplayStatus} from '../src/utils/kyc';

describe('isKycVerified', () => {
  it('is false when the profile has no KYC info at all', () => {
    expect(isKycVerified(null)).toBe(false);
    expect(isKycVerified(undefined)).toBe(false);
    expect(isKycVerified({})).toBe(false);
  });

  it('is false for an Incomplete status with no escrow IDs', () => {
    expect(isKycVerified({kycStatus: 'Incomplete'})).toBe(false);
  });

  it('is false for Pending and Rejected without escrow IDs', () => {
    expect(isKycVerified({kycStatus: 'Pending'})).toBe(false);
    expect(isKycVerified({kycStatus: 'Rejected'})).toBe(false);
  });

  it('is true when kycStatus is Verified', () => {
    expect(isKycVerified({kycStatus: 'Verified'})).toBe(true);
  });

  it('is true when the seller escrow ID is present even if kycStatus is stale/absent', () => {
    expect(isKycVerified({kycEscrowId: 'ESC-1'})).toBe(true);
    expect(isKycVerified({kycStatus: 'Incomplete', kycEscrowId: 'ESC-1'})).toBe(true);
  });

  it('is true when the single escrow identity is present even if kycStatus is stale/absent', () => {
    // One escrow identity per user (spec §2.1) — there is no separate buyer ID.
    expect(isKycVerified({kycEscrowId: 'ESC-9'})).toBe(true);
    expect(isKycVerified({kycStatus: 'Incomplete', kycEscrowId: 'ESC-9'})).toBe(true);
  });
});

describe('kycDisplayStatus', () => {
  it('reports Verified when the underlying gate passes', () => {
    expect(kycDisplayStatus({kycStatus: 'Verified'})).toBe('Verified');
    expect(kycDisplayStatus({kycEscrowId: 'ESC-1'})).toBe('Verified');
  });

  it('falls back to the raw kycStatus otherwise', () => {
    expect(kycDisplayStatus({kycStatus: 'Pending'})).toBe('Pending');
    expect(kycDisplayStatus({kycStatus: 'Rejected'})).toBe('Rejected');
  });

  it('reports Incomplete when nothing is set', () => {
    expect(kycDisplayStatus(undefined)).toBe('Incomplete');
    expect(kycDisplayStatus({})).toBe('Incomplete');
  });
});
