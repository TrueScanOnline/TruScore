/**
 * Governed additive / allergen Result surface contract (Instruction 020 F3).
 *
 * - Additives: prevailing ingredients text + OFF additives_tags via S25 merge.
 * - Allergens: OFF allergens_tags when present are "established"; empty tags are
 *   "not_established" — never interpreted as confirmed absence.
 * MVP allergens UI visibility remains gated separately (isMvpAllergensUiEnabled).
 */

import { mergeRenderedAdditives, type S25MergedDetection } from './merge';

export type AllergenEstablishment = 'established' | 'not_established';

export type AdditiveAllergenSurface = {
  prevailingIngredientsText: string | null;
  additives: S25MergedDetection;
  allergenTags: string[];
  allergenEstablishment: AllergenEstablishment;
  /** True only when allergens are established and the list is non-empty. */
  allergensPresent: boolean;
};

export function resolvePrevailingIngredientsText(product: {
  ingredients_text?: string | null;
  rveelGovernedIngredientsText?: string | null;
}): string | null {
  const governed = product.rveelGovernedIngredientsText?.trim();
  if (governed) return governed;
  const source = product.ingredients_text?.trim();
  return source || null;
}

export function resolveAdditiveAllergenSurface(input: {
  ingredients_text?: string | null;
  rveelGovernedIngredientsText?: string | null;
  additives_tags?: string[] | null;
  allergens_tags?: string[] | null;
  firedBodyLedgerIds?: string[] | null;
}): AdditiveAllergenSurface {
  const prevailingIngredientsText = resolvePrevailingIngredientsText(input);
  const allergenTags = (input.allergens_tags || [])
    .map((tag) => String(tag || '').trim())
    .filter(Boolean);
  const allergenEstablishment: AllergenEstablishment =
    allergenTags.length > 0 ? 'established' : 'not_established';
  const additives = mergeRenderedAdditives({
    firedBodyLedgerIds: input.firedBodyLedgerIds || [],
    ingredientsText: prevailingIngredientsText,
    additivesTags: input.additives_tags ?? null,
  });
  return {
    prevailingIngredientsText,
    additives,
    allergenTags,
    allergenEstablishment,
    allergensPresent: allergenEstablishment === 'established' && allergenTags.length > 0,
  };
}
