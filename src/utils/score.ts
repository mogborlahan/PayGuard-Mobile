import {Colors} from '../theme';

export interface TierPalette {
  label: string;
  color: string;
  light: string;
}

const TIERS = [
  {label: 'Strong', color: Colors.success, light: Colors.successLight},
  {label: 'Good', color: '#14b8a6', light: 'rgba(20, 184, 166, 0.10)'},
  {label: 'Fair', color: Colors.warning, light: Colors.warningLight},
  {label: 'Developing', color: Colors.danger, light: Colors.dangerLight},
] as const;

/**
 * Shared score-tier palette for the 4-band trust/KYC scales.
 *
 * DashboardScreen and KycScreen both rank a numeric score into the same
 * 4 tiers (Strong / Good / Fair / Developing) using the SAME colors — only
 * the thresholds differ per context, so callers pass theirs. The color
 * triples (the duplication flagged in the UI audit) live here, not inline.
 */
export function scoreTier(score: number, strong: number, good: number, fair: number): TierPalette {
  if (score >= strong) return TIERS[0];
  if (score >= good) return TIERS[1];
  if (score >= fair) return TIERS[2];
  return TIERS[3];
}