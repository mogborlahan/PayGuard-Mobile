//  Transaction utility helpers

/**
 * Lifecycle progress % per transaction status — single source of truth shared
 * by the dashboard row progress bar and the detail-screen Progress card, so
 * both surfaces always agree. Unknown statuses fall back to a small floor.
 */
export const STATUS_PROGRESS: Record<string, number> = {
  'Pending': 10,
  'AwaitingFunding': 20,
  'Funded': 30,
  'InProgress': 50,
  // displayStatus headline for any funded/in-progress txn with an active delivery
  // record (backend ComputeDisplayStatus) — same lifecycle point as InProgress.
  'Dispatched': 50,
  'Delivered': 70,
  'Released': 100,
  'Completed': 100,
  'Cancelled': 100,
  'Refunded': 100,
};

export function progressFor(status: string | undefined | null): number {
  return STATUS_PROGRESS[status ?? ''] || 5;
}

/**
 * True when a transaction is refunded/archived — terminal, no actions, detail
 * screen unreachable. Reads displayStatus FIRST so the internal payout states
 * (PayoutInitiated/PayoutSettled/PayoutFailed) — whose headline still reads
 * "Refunded" — are treated as refunded even while the raw status differs.
 * Shared by TransactionsScreen (disabled "Refunded" tag on the row) and
 * TransactionDetailScreen (action-surface guard) so both surfaces agree.
 */
export function isRefundedTxn(txn: {
  displayStatus?: string | null;
  status?: string | null;
  refundedAt?: string | null;
} | null | undefined): boolean {
  return !!txn && ((txn.displayStatus || txn.status) === 'Refunded' || !!txn.refundedAt);
}

/**
 * Case-insensitive GUID comparison for party identity. The same GUID can arrive
 * in different casing from the login/JWT vs the transaction DTO (and users may
 * switch roles), so a strict === would silently mark the user as a stranger.
 * Shared by DashboardScreen (per-transaction CTA role) and
 * TransactionDetailScreen (buyer/seller view) so both surfaces never drift.
 */
export function sameUser(a?: string | null, b?: string | null): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

export interface ParsedDescription {
  category: string | null;
  text: string;
  /** Item name only — no [Category] prefix and no " — " detailed-description suffix. */
  name: string;
}

/**
 * Extracts a [Category] prefix from a transaction description string.
 * Descriptions are stored as "[Electronics] Used iPhone 14 — barely used, 256GB"
 * so this splits the category from the item text, and the item text from the
 * detailed description that follows the " — " separator.
 */
/**
 * Exact seller payout: (EscrowAmount × (1 − SellerFeeBps/10000)) + DeliveryFee.
 * Delivery fee is exempt from the platform fee. No approximations.
 * Falls back to `amount` when fee fields are missing (legacy transactions).
 */
export function sellerPayout(t: {
  escrowAmount?: number;
  sellerFeeBps?: number;
  deliveryFee?: number;
  amount?: number;
}): number {
  const escrowAmt = t.escrowAmount || t.amount || 0;
  const feeBps = t.sellerFeeBps ?? 100;
  const delivery = t.deliveryFee || 0;
  return Math.round((escrowAmt * (1 - feeBps / 10000)) + delivery);
}

export function parseDescription(desc: string | null | undefined): ParsedDescription {
  if (!desc) return {category: null, text: '-', name: '-'};
  const match = desc.match(/^\[([^\]]+)\]\s*(.*)/);
  const category = match ? match[1] : null;
  const text = match ? (match[2] || '-') : desc;
  const name = text.split(' — ')[0].trim() || (text.trim() || '-');
  return {category, text, name};
}
