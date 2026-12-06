/**
 * The words that travel with a share.
 * The coloured card carries the layout. This caption is the tappable path back.
 * Keep it short, honest, and free of unsupported safety or quality claims.
 */

export function buildReceiverCaption(input: {
  note?: string;
  productName: string;
  section: string;
  summary?: string;
  url?: string;
  includeSummary: boolean;
}): string {
  const lines: string[] = [];
  const note = input.note?.trim();
  if (note) lines.push(note, '');
  const name = input.productName.trim() || 'This product';
  const section = input.section.trim() || 'Rveel';
  lines.push(name);
  lines.push(section);
  lines.push('See what Rveel shows for this product.');
  const summary = input.summary?.trim();
  if (input.includeSummary && summary) {
    const compact = summary.length > 160 ? `${summary.slice(0, 157)}…` : summary;
    lines.push('', compact);
  }
  const url = input.url?.trim();
  if (url) lines.push('', 'Open in Rveel', url);
  return lines.join('\n');
}
