//  Transaction utility helpers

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
