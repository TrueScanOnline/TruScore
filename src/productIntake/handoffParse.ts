/**
 * Parse NPF candidate serialized text back into EA-structured facts.
 * Reconstructs fields the contribution form already collected — no admission-rule change.
 */

import type {
  NutritionAttribute,
  NutritionBasis,
  StatedNutritionAmount,
} from '../ingredientsNutrition/nutritionSchema';
import type { OriginStructuredEvidence } from '../contributions/originStructured';

const NUTRITION_ATTRIBUTES = new Set<NutritionAttribute>([
  'energy-kcal',
  'energy-kj',
  'fat',
  'saturated-fat',
  'carbohydrates',
  'sugars',
  'fiber',
  'proteins',
  'sodium',
]);

const ORIGIN_LABEL_TO_TYPE: Record<string, OriginStructuredEvidence['claimType']> = {
  'grown in': 'grown_in',
  'product of': 'produced_in',
  'produced in': 'produced_in',
  'made in': 'made_in',
  'packed in': 'packed_in',
  'ingredient from': 'ingredient_origin',
};

export function parseIntakeNutritionText(nutritionText: string | null | undefined): {
  basis: NutritionBasis;
  amounts: StatedNutritionAmount[];
} | null {
  const raw = (nutritionText || '').trim();
  if (!raw) return null;
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  let basis: NutritionBasis = 'per_100g';
  const amounts: StatedNutritionAmount[] = [];
  for (const line of lines) {
    const basisMatch = /^Basis:\s*(per_100g|per_100ml|per_serving)\s*$/i.exec(line);
    if (basisMatch) {
      basis = basisMatch[1].toLowerCase() as NutritionBasis;
      continue;
    }
    const amountMatch = /^([a-z0-9-]+)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*(kJ|kcal|g|mg)\s*$/i.exec(line);
    if (!amountMatch) continue;
    const attribute = amountMatch[1].toLowerCase() as NutritionAttribute;
    if (!NUTRITION_ATTRIBUTES.has(attribute)) continue;
    const value = Number(amountMatch[2]);
    if (!Number.isFinite(value)) continue;
    const unitRaw = amountMatch[3];
    const unit =
      unitRaw.toLowerCase() === 'kj'
        ? 'kJ'
        : unitRaw.toLowerCase() === 'kcal'
          ? 'kcal'
          : unitRaw.toLowerCase() === 'mg'
            ? 'mg'
            : 'g';
    amounts.push({ attribute, value, unit: unit as StatedNutritionAmount['unit'] });
  }
  if (amounts.length === 0) return null;
  return { basis, amounts };
}

export type ParsedOriginLine = {
  claimType: OriginStructuredEvidence['claimType'];
  primaryCountry: string;
  ingredientSubject?: string;
  statement: string;
};

export function parseIntakeOriginsText(originsText: string | null | undefined): ParsedOriginLine[] {
  const raw = (originsText || '').trim();
  if (!raw) return [];
  const out: ParsedOriginLine[] = [];
  for (const line of raw
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter(Boolean)) {
    const parts = line
      .split('·')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) continue;
    const head = parts[0];
    const headMatch = /^([^:]+):\s*(.+)$/.exec(head);
    if (!headMatch) continue;
    const label = headMatch[1].trim().toLowerCase();
    const place = headMatch[2].trim();
    const claimType = ORIGIN_LABEL_TO_TYPE[label];
    if (!claimType || !place) continue;
    let ingredientSubject: string | undefined;
    for (const part of parts.slice(1)) {
      const ingredientMatch = /^ingredient\s+(.+)$/i.exec(part);
      if (ingredientMatch) ingredientSubject = ingredientMatch[1].trim();
    }
    out.push({
      claimType,
      primaryCountry: place,
      ingredientSubject,
      statement: line,
    });
  }
  return out;
}

export function splitIntakeLines(text: string | null | undefined): string[] {
  return (text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Synthetic / internal test barcodes must never be written to live OFF. */
export function isSyntheticIntakeBarcode(barcode: string): boolean {
  const code = barcode.trim();
  if (!/^\d{8,14}$/.test(code)) return true;
  if (code.startsWith('2099')) return true;
  if (/^0{8,}$/.test(code)) return true;
  return false;
}
