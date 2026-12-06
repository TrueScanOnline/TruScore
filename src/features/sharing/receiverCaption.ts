/**
 * The words that travel with a share.
 * Compact SH-14 composition: optional note, product + context, one curiosity line, one HTTPS link.
 * Full assessment detail stays on the card image / in-app.
 */

export function buildReceiverCaption(input: {
  note?: string;
  productName: string;
  section: string;
  summary?: string;
  url?: string;
  /** @deprecated SH-14 — summaries/score lists are omitted from outbound captions. */
  includeSummary?: boolean;
}): string {
  const lines: string[] = [];
  const note = input.note?.trim();
  if (note) lines.push(note, '');
  const name = input.productName.trim() || 'This product';
  const section = input.section.trim() || 'Rveel';
  lines.push(`${name} · ${section}`);
  lines.push('See what Rveel shows for this product.');
  const url = input.url?.trim();
  if (url) lines.push('', url);
  return lines.join('\n');
}
