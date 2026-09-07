/**
 * KYC-completion helpers shared across screens.
 *
 * A user is verified when the profile says so OR their escrow identity is present
 * (the single escrow ID is only minted when BVN + payout bank account complete — see
 * backend TryCompleteKycFromComponents). The ID fallback guarantees a verified user
 * is never nagged to "Complete KYC" while kycStatus is stale or still loading. There
 * is one escrow identity per user (spec §2.1) — no separate buyer/seller IDs.
 */

type KycCandidate = {
  kycStatus?: string;
  kycEscrowId?: string | null;
} | null | undefined;

export function isKycVerified(user: KycCandidate): boolean {
  return user?.kycStatus === 'Verified' || !!user?.kycEscrowId;
}

export function kycDisplayStatus(user: KycCandidate): string {
  return isKycVerified(user) ? 'Verified' : (user?.kycStatus || 'Incomplete');
}
