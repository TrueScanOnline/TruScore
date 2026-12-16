/**
 * Independent OFF ingredients/nutrition read-back for NPF publication completion.
 * Does not write. Compares the immutable approved payload to live World OFF product JSON.
 */

import { officialOffWriteTarget } from '../truescan-src/evidenceAuthority/authority';
import { publicOrigin } from './npfOffIdentityTransport';

export type NpfOffFieldIntent = {
  ingredientsText: string;
  nutriments: Record<string, number>;
  nutritionDataPer?: string;
  /** Write-form unit keys from the approved payload (nutriment_*_unit). */
  units: Record<string, string>;
  /** Every nutrient read-key that must be present on OFF for confirmation. */
  requiredNutrientKeys: string[];
};

export type NpfOffFieldReadback = {
  available: boolean;
  retrievalFailed: boolean;
  ingredientsText: string | null;
  nutriments: Record<string, number>;
  nutritionDataPer: string | null;
  nutrientUnits: Record<string, string>;
};

export type NpfOffFieldMatchResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'retrieval_failed'
        | 'product_unavailable'
        | 'ingredients_mismatch'
        | 'nutrition_mismatch'
        | 'basis_mismatch'
        | 'unit_mismatch'
        | 'required_field_missing'
        | 'intent_empty'
        | 'intent_incomplete';
      detail?: string;
    };

/** Map write-form nutriment_* keys onto OFF v2 nutriments object keys. */
export function offReadKeyForWriteField(writeKey: string, nutritionDataPer?: string): string | null {
  if (!writeKey.startsWith('nutriment_')) return null;
  if (writeKey.endsWith('_unit')) return null;
  const rest = writeKey.slice('nutriment_'.length);
  if (rest.endsWith('_serving') || rest.endsWith('_100ml') || rest.endsWith('_100g')) return rest;
  const suffix =
    nutritionDataPer === 'serving' ? 'serving' : nutritionDataPer === '100ml' ? '100ml' : '100g';
  return `${rest}_${suffix}`;
}

/**
 * Build read-back intent from a single immutable approved OFF field map.
 * Does not aggregate queued dispatch rows (021 #2).
 */
export function intentFromApprovedOffFields(
  approvedFields: Record<string, string>
): NpfOffFieldIntent {
  const ingredientsText =
    typeof approvedFields.ingredients_text === 'string'
      ? approvedFields.ingredients_text.trim()
      : '';
  const nutritionDataPer =
    typeof approvedFields.nutrition_data_per === 'string' &&
    approvedFields.nutrition_data_per.trim()
      ? approvedFields.nutrition_data_per.trim()
      : undefined;
  const nutriments: Record<string, number> = {};
  const units: Record<string, string> = {};
  const requiredNutrientKeys: string[] = [];

  for (const [key, raw] of Object.entries(approvedFields)) {
    if (key.endsWith('_unit') && key.startsWith('nutriment_')) {
      const nutrient = key.slice('nutriment_'.length, -'_unit'.length);
      if (typeof raw === 'string' && raw.trim()) units[nutrient] = raw.trim();
      continue;
    }
    const readKey = offReadKeyForWriteField(key, nutritionDataPer);
    if (!readKey) continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    nutriments[readKey] = value;
    if (!requiredNutrientKeys.includes(readKey)) requiredNutrientKeys.push(readKey);
  }

  return {
    ingredientsText,
    nutriments,
    nutritionDataPer,
    units,
    requiredNutrientKeys: requiredNutrientKeys.sort(),
  };
}

/**
 * @deprecated Prefer intentFromApprovedOffFields. Aggregating queued rows is the
 * failure mode Instruction 021 #2 forbids for verification.
 */
export function intentFromOffDispatchFields(
  fieldSets: Array<Record<string, string>>
): NpfOffFieldIntent {
  const merged: Record<string, string> = {};
  for (const fields of fieldSets) {
    Object.assign(merged, fields);
  }
  return intentFromApprovedOffFields(merged);
}

/** Required panel attributes (aside from energy) that an approved NPF payload must carry. */
export const NPF_OFF_REQUIRED_NUTRIENT_STEMS = [
  'fat',
  'saturated-fat',
  'carbohydrates',
  'sugars',
  'proteins',
  'sodium',
] as const;

export function approvedOffPayloadIsComplete(intent: NpfOffFieldIntent): {
  ok: boolean;
  detail?: string;
} {
  if (!intent.ingredientsText.trim()) {
    return { ok: false, detail: 'ingredients_text_missing' };
  }
  if (!intent.nutritionDataPer) {
    return { ok: false, detail: 'nutrition_data_per_missing' };
  }
  const stems = new Set(
    intent.requiredNutrientKeys.map((key) => key.replace(/_(100g|100ml|serving)$/, ''))
  );
  const hasEnergy = stems.has('energy-kj') || stems.has('energy-kcal');
  if (!hasEnergy) return { ok: false, detail: 'energy_missing' };
  for (const stem of NPF_OFF_REQUIRED_NUTRIENT_STEMS) {
    if (!stems.has(stem)) return { ok: false, detail: `required_nutrient_missing:${stem}` };
  }
  for (const stem of NPF_OFF_REQUIRED_NUTRIENT_STEMS) {
    if (intent.nutritionDataPer === '100g' && !intent.units[stem]) {
      // Unit keys are part of the approved write payload for per_100g.
      return { ok: false, detail: `unit_missing:${stem}` };
    }
  }
  return { ok: true };
}

/**
 * Compare nutrients in canonical OFF numeric units (e.g. sodium as grams).
 * Universal 0.051 tolerance is forbidden — it masked 225 mg vs 175 mg (0.225 g vs 0.175 g).
 * Allow only microscopic float noise relative to magnitude (1e-9 relative, 1e-9 absolute floor).
 */
export function nutrientsMatchWithinPrecision(expected: number, got: number): boolean {
  if (!Number.isFinite(expected) || !Number.isFinite(got)) return false;
  if (expected === got) return true;
  const absTol = 1e-9;
  const relTol = 1e-9 * Math.max(Math.abs(expected), Math.abs(got), 1);
  return Math.abs(got - expected) <= Math.max(absTol, relTol);
}

/** Explicit sodium mg→g canonicalisation for write/read contracts. */
export function canonicalSodiumGramsFromMg(mg: number): number {
  return mg / 1000;
}

export function matchNpfOffFieldsReadback(
  intent: NpfOffFieldIntent,
  readback: NpfOffFieldReadback
): NpfOffFieldMatchResult {
  if (!intent.ingredientsText.trim() && Object.keys(intent.nutriments).length === 0) {
    return { ok: false, reason: 'intent_empty' };
  }
  const completeness = approvedOffPayloadIsComplete(intent);
  if (!completeness.ok) {
    return { ok: false, reason: 'intent_incomplete', detail: completeness.detail };
  }
  if (readback.retrievalFailed) return { ok: false, reason: 'retrieval_failed' };
  if (!readback.available) return { ok: false, reason: 'product_unavailable' };

  const gotIngredients = (readback.ingredientsText || '').trim();
  if (gotIngredients !== intent.ingredientsText.trim()) {
    return { ok: false, reason: 'ingredients_mismatch', detail: `off=${gotIngredients.slice(0, 80)}` };
  }

  if (
    intent.nutritionDataPer &&
    (readback.nutritionDataPer || '').trim() !== intent.nutritionDataPer
  ) {
    return {
      ok: false,
      reason: 'basis_mismatch',
      detail: `expected ${intent.nutritionDataPer} got ${readback.nutritionDataPer}`,
    };
  }

  for (const key of intent.requiredNutrientKeys) {
    if (!(key in readback.nutriments)) {
      return { ok: false, reason: 'required_field_missing', detail: `missing:${key}` };
    }
  }

  for (const [key, expected] of Object.entries(intent.nutriments)) {
    const got = readback.nutriments[key];
    if (typeof got !== 'number' || !Number.isFinite(got)) {
      return { ok: false, reason: 'nutrition_mismatch', detail: `missing:${key}` };
    }
    if (!nutrientsMatchWithinPrecision(expected, got)) {
      return {
        ok: false,
        reason: 'nutrition_mismatch',
        detail: `${key}: expected ${expected} got ${got}`,
      };
    }
  }

  // Units: when OFF returns a unit string it must match the approved write unit.
  // When OFF omits units, fall back to established OFF schema semantics for the stem
  // (mass nutrients are grams; energy-kj is kJ; energy-kcal is kcal) — never invent
  // a conflicting unit. Ambiguous non-schema units without read-back confirmation fail.
  for (const [stem, expectedUnit] of Object.entries(intent.units)) {
    const gotUnit = readback.nutrientUnits[stem];
    if (gotUnit) {
      if (gotUnit !== expectedUnit) {
        return {
          ok: false,
          reason: 'unit_mismatch',
          detail: `${stem}: expected ${expectedUnit} got ${gotUnit}`,
        };
      }
      continue;
    }
    const schemaUnit = offSchemaUnitForNutrientStem(stem);
    if (!schemaUnit) {
      return {
        ok: false,
        reason: 'unit_mismatch',
        detail: `unit_unresolved:${stem}`,
      };
    }
    if (schemaUnit !== expectedUnit) {
      return {
        ok: false,
        reason: 'unit_mismatch',
        detail: `${stem}: expected ${expectedUnit} schema ${schemaUnit}`,
      };
    }
  }

  return { ok: true };
}

/** Established OFF v2 unit for a nutrient stem when the API omits *_unit. */
export function offSchemaUnitForNutrientStem(stem: string): string | null {
  const base = stem.replace(/_(100g|100ml|serving)$/, '');
  if (base === 'energy-kj') return 'kJ';
  if (base === 'energy-kcal') return 'kcal';
  if (
    base === 'fat' ||
    base === 'saturated-fat' ||
    base === 'carbohydrates' ||
    base === 'sugars' ||
    base === 'fiber' ||
    base === 'proteins' ||
    base === 'sodium'
  ) {
    return 'g';
  }
  return null;
}

export async function readBackNpfOffProductFields(input: {
  barcode: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffFieldReadback> {
  const env = input.env || process.env;
  const origin = publicOrigin(env);
  if (!origin) {
    return {
      available: false,
      retrievalFailed: true,
      ingredientsText: null,
      nutriments: {},
      nutritionDataPer: null,
      nutrientUnits: {},
    };
  }
  if (!officialOffWriteTarget(`${origin}/cgi/product_jqm2.pl`)) {
    return {
      available: false,
      retrievalFailed: true,
      ingredientsText: null,
      nutriments: {},
      nutritionDataPer: null,
      nutrientUnits: {},
    };
  }
  const fetchImpl = input.fetchImpl || fetch;
  const url = `${origin}/api/v2/product/${encodeURIComponent(input.barcode)}.json?fields=ingredients_text,nutriments,nutrition_data_per,product_name`;
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': 'Rveel-NPF4/0.1 (read-back; no write)' },
    });
    if (!response.ok) {
      return {
        available: false,
        retrievalFailed: true,
        ingredientsText: null,
        nutriments: {},
        nutritionDataPer: null,
        nutrientUnits: {},
      };
    }
    const body = (await response.json()) as {
      status?: number;
      product?: {
        ingredients_text?: string;
        nutriments?: Record<string, unknown>;
        nutrition_data_per?: string;
      };
    };
    if (body.status !== 1 || !body.product) {
      return {
        available: false,
        retrievalFailed: false,
        ingredientsText: null,
        nutriments: {},
        nutritionDataPer: null,
        nutrientUnits: {},
      };
    }
    const nutriments: Record<string, number> = {};
    const nutrientUnits: Record<string, string> = {};
    for (const [key, value] of Object.entries(body.product.nutriments || {})) {
      if (typeof value === 'number' && Number.isFinite(value)) nutriments[key] = value;
      if (typeof value === 'string' && key.endsWith('_unit')) {
        nutrientUnits[key.slice(0, -'_unit'.length)] = value;
      }
    }
    return {
      available: true,
      retrievalFailed: false,
      ingredientsText:
        typeof body.product.ingredients_text === 'string' ? body.product.ingredients_text : null,
      nutriments,
      nutritionDataPer:
        typeof body.product.nutrition_data_per === 'string' ? body.product.nutrition_data_per : null,
      nutrientUnits,
    };
  } catch {
    return {
      available: false,
      retrievalFailed: true,
      ingredientsText: null,
      nutriments: {},
      nutritionDataPer: null,
      nutrientUnits: {},
    };
  }
}
