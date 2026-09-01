/**
 * KYC-completion helpers shared across screens.
 *
 * A user is verified when the profile says so OR their Escrow IDs are present
 * (IDs are only minted when BVN + payout bank account complete — see backend
 * TryCompleteKycFromComponents). The ID fallback guarantees a verified user is
 * never nagged to "Complete KYC" while kycStatus is stale or still loading.
 */

export function isKycVerified(user: {kycStatus?: string; kycEscrowId?: string | null; buyerEscrowId?: string | null} | null | undefined): boolean {
  return user?.kycStatus === 'Verified' || !!user?.kycEscrowId || !!user?.buyerEscrowId;
}

export function kycDisplayStatus(user: {kycStatus?: string; kycEscrowId?: string | null; buyerEscrowId?: string | null} | null | undefined): string {
  return isKycVerified(user) ? 'Verified' : (user?.kycStatus || 'Incomplete');
}
