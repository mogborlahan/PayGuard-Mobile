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
  'Delivered': 70,
  'Released': 100,
  'Completed': 100,
  'Cancelled': 100,
};

export function progressFor(status: string | undefined | null): number {
  return STATUS_PROGRESS[status ?? ''] || 5;
}

export interface ParsedDescription {
  category: string | null;
  text: string;
}

/**
 * Extracts a [Category] prefix from a transaction description string.
 * Descriptions are stored as "[Electronics] Used iPhone 14" and this
 * splits the category from the item text.
 */
export function parseDescription(desc: string | null | undefined): ParsedDescription {
  if (!desc) return {category: null, text: '-'};
  const match = desc.match(/^\[([^\]]+)\]\s*(.*)/);
  if (match) {
    return {category: match[1], text: match[2] || '-'};
  }
  return {category: null, text: desc};
}
