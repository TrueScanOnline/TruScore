/**
 * Outbound link-share caption (SH-16).
 * Minimal: optional note, one product·Rveel line, one HTTPS URL.
 * Rich preview / full assessment detail live in OG + app — not in the message body.
 */

export function buildReceiverCaption(input: {
  note?: string;
  productName: string;
  section?: string;
  summary?: string;
  url?: string;
  /** @deprecated — summaries are never appended to link captions. */
  includeSummary?: boolean;
}): string {
  void input.section;
  void input.summary;
  void input.includeSummary;
  const lines: string[] = [];
  const note = input.note?.trim();
  if (note) lines.push(note, '');
  const name = input.productName.trim() || 'This product';
  lines.push(`${name} · Rveel`);
  const url = input.url?.trim();
  if (url) lines.push('', url);
  return lines.join('\n');
}
