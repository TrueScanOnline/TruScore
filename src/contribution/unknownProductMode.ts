/**
 * Unknown-product contribution mode helpers for PacketContributionModal.
 *
 * AMBER: orchestration only — builds one NPF 3.0 candidate-intake payload from the
 * existing USER CONTRIBUTION form fields. Does not write Evidence Authority,
 * create catalogue products, score, or publish.
 */

import type { ProductOriginsClaimType } from '../origins/governedFacts';
import {
  nutritionAmountsToSubmit,
  type NutritionSourcePrefill,
  type OriginContributionDraft,
} from './governedDisplayProjection';
import {
  createIdempotencyKey,
  validateUnknownProductIntakeDraft,
} from '../productIntake/validation';
import type { ProductIntakeDraft, ProductIntakePhoto } from '../productIntake/types';
import { emptyIntakeDraft } from '../productIntake/draftStore';

export type UnknownProductSection =
  'name' | 'photo' | 'nutrition' | 'ingredients' | 'origins' | 'packetClaims';

export const UNKNOWN_PRODUCT_MANDATORY_SECTIONS: readonly UnknownProductSection[] = [
  'name',
  'photo',
  'nutrition',
  'ingredients',
] as const;

export const UNKNOWN_PRODUCT_OPTIONAL_SECTIONS: readonly UnknownProductSection[] = [
  'origins',
  'packetClaims',
] as const;

export const UNKNOWN_PRODUCT_SECTION_LABEL: Record<UnknownProductSection, string> = {
  name: 'Product name',
  photo: 'Product photo',
  nutrition: 'Nutrition',
  ingredients: 'Ingredients',
  origins: 'Product origins',
  packetClaims: 'Packet claims',
};

const ORIGIN_TYPE_LABEL: Record<ProductOriginsClaimType, string> = {
  grown_in: 'Grown in',
  produced_in: 'Product of',
  made_in: 'Made in',
  packed_in: 'Packed in',
  ingredient_origin: 'Ingredient from',
};

export function serializeNutritionForIntake(nutrition: NutritionSourcePrefill): string {
  const amounts = nutritionAmountsToSubmit(nutrition, {
    basis: nutrition.basis || 'per_100g',
    amounts: {},
    sodiumUnit: nutrition.sodiumUnit || 'mg',
  });
  if (amounts.length === 0) return '';
  const basis = nutrition.basis || 'per_100g';
  const lines = amounts.map(row => `${row.attribute}: ${row.value} ${row.unit}`);
  return `Basis: ${basis}\n${lines.join('\n')}`;
}

export function nutritionMandatoryReady(nutrition: NutritionSourcePrefill): boolean {
  return (
    nutritionAmountsToSubmit(nutrition, {
      basis: nutrition.basis || 'per_100g',
      amounts: {},
      sodiumUnit: nutrition.sodiumUnit || 'mg',
    }).length > 0
  );
}

export function serializeOriginsForIntake(rows: OriginContributionDraft[]): string {
  const lines: string[] = [];
  for (const row of rows) {
    if (!row.claimType || !row.place.trim()) continue;
    const typeLabel = ORIGIN_TYPE_LABEL[row.claimType] || row.claimType;
    const parts = [`${typeLabel}: ${row.place.trim()}`];
    if (row.ingredient.trim()) parts.push(`ingredient ${row.ingredient.trim()}`);
    if (row.percentage.trim() && !row.percentageNotStated) {
      parts.push(`${row.qualifier || 'exactly'} ${row.percentage.trim()}%`);
    }
    if (row.wording.trim()) parts.push(`pack: ${row.wording.trim()}`);
    lines.push(parts.join(' · '));
  }
  return lines.join('\n');
}

export function serializePacketForIntake(args: { claims: string[]; certifications: string[] }): {
  claimsText: string;
  certificationsText: string;
} {
  return {
    claimsText: args.claims
      .map(row => row.trim())
      .filter(Boolean)
      .join('\n'),
    certificationsText: args.certifications
      .map(row => row.trim())
      .filter(Boolean)
      .join('\n'),
  };
}

export type UnknownProductFormSnapshot = {
  barcode: string;
  productName: string;
  brand?: string;
  brandUnknown?: boolean;
  ingredientsText: string;
  nutrition: NutritionSourcePrefill;
  origins: OriginContributionDraft[];
  claims: string[];
  certifications: string[];
  photos: ProductIntakePhoto[];
  idempotencyKey?: string;
  submissionId?: string;
};

export type UnknownProductReadiness = {
  name: boolean;
  photo: boolean;
  nutrition: boolean;
  ingredients: boolean;
  allMandatory: boolean;
  missing: UnknownProductSection[];
};

export function unknownProductReadiness(
  snapshot: UnknownProductFormSnapshot
): UnknownProductReadiness {
  const name = snapshot.productName.trim().length > 0;
  const photo = snapshot.photos.some(
    p => p.kind === 'front_of_pack' && typeof p.base64 === 'string' && p.base64.length > 0
  );
  const nutrition = nutritionMandatoryReady(snapshot.nutrition);
  const ingredients = snapshot.ingredientsText.trim().length > 0;
  const missing: UnknownProductSection[] = [];
  if (!name) missing.push('name');
  if (!photo) missing.push('photo');
  if (!nutrition) missing.push('nutrition');
  if (!ingredients) missing.push('ingredients');
  return {
    name,
    photo,
    nutrition,
    ingredients,
    allMandatory: missing.length === 0,
    missing,
  };
}

export function buildUnknownProductDraft(snapshot: UnknownProductFormSnapshot): ProductIntakeDraft {
  const packet = serializePacketForIntake({
    claims: snapshot.claims,
    certifications: snapshot.certifications,
  });
  const base = emptyIntakeDraft(snapshot.barcode);
  return {
    ...base,
    productName: snapshot.productName.trim(),
    brand: snapshot.brandUnknown ? '' : (snapshot.brand || '').trim(),
    brandUnknown: snapshot.brandUnknown === true,
    ingredientsText: snapshot.ingredientsText.trim(),
    nutritionText: serializeNutritionForIntake(snapshot.nutrition),
    originsText: serializeOriginsForIntake(snapshot.origins),
    claimsText: packet.claimsText,
    certificationsText: packet.certificationsText,
    photos: snapshot.photos,
    idempotencyKey: snapshot.idempotencyKey?.trim() || createIdempotencyKey(snapshot.barcode),
    submissionId: snapshot.submissionId || base.submissionId,
    updatedAt: Date.now(),
  };
}

export function validateUnknownProductForm(snapshot: UnknownProductFormSnapshot) {
  const readiness = unknownProductReadiness(snapshot);
  if (!readiness.allMandatory) {
    const labels = readiness.missing.map(key => UNKNOWN_PRODUCT_SECTION_LABEL[key]).join(', ');
    return {
      ok: false as const,
      reason: `Complete required sections before submitting: ${labels}.`,
    };
  }
  const draft = buildUnknownProductDraft(snapshot);
  return validateUnknownProductIntakeDraft(draft);
}
