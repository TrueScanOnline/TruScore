/**
 * Independent OFF ingredients/nutrition read-back for NPF publication completion (020 F1).
 * Does not write. Compares dispatched field intent to live World OFF product JSON.
 */

import { officialOffWriteTarget } from '../truescan-src/evidenceAuthority/authority';
import { publicOrigin } from './npfOffIdentityTransport';

export type NpfOffFieldIntent = {
  ingredientsText: string;
  nutriments: Record<string, number>;
  nutritionDataPer?: string;
};

export type NpfOffFieldReadback = {
  available: boolean;
  retrievalFailed: boolean;
  ingredientsText: string | null;
  nutriments: Record<string, number>;
  nutritionDataPer: string | null;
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
        | 'intent_empty';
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

export function intentFromOffDispatchFields(
  fieldSets: Array<Record<string, string>>
): NpfOffFieldIntent {
  let ingredientsText = '';
  let nutritionDataPer: string | undefined;
  const nutriments: Record<string, number> = {};
  for (const fields of fieldSets) {
    if (typeof fields.ingredients_text === 'string' && fields.ingredients_text.trim()) {
      ingredientsText = fields.ingredients_text.trim();
    }
    if (typeof fields.nutrition_data_per === 'string' && fields.nutrition_data_per.trim()) {
      nutritionDataPer = fields.nutrition_data_per.trim();
    }
    for (const [key, raw] of Object.entries(fields)) {
      const readKey = offReadKeyForWriteField(key, nutritionDataPer);
      if (!readKey) continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      nutriments[readKey] = value;
    }
  }
  return { ingredientsText, nutriments, nutritionDataPer };
}

export function matchNpfOffFieldsReadback(
  intent: NpfOffFieldIntent,
  readback: NpfOffFieldReadback
): NpfOffFieldMatchResult {
  if (!intent.ingredientsText.trim() && Object.keys(intent.nutriments).length === 0) {
    return { ok: false, reason: 'intent_empty' };
  }
  if (readback.retrievalFailed) return { ok: false, reason: 'retrieval_failed' };
  if (!readback.available) return { ok: false, reason: 'product_unavailable' };
  if (intent.ingredientsText.trim()) {
    const got = (readback.ingredientsText || '').trim();
    if (got !== intent.ingredientsText.trim()) {
      return { ok: false, reason: 'ingredients_mismatch', detail: `off=${got.slice(0, 80)}` };
    }
  }
  for (const [key, expected] of Object.entries(intent.nutriments)) {
    const got = readback.nutriments[key];
    if (typeof got !== 'number' || !Number.isFinite(got)) {
      return { ok: false, reason: 'nutrition_mismatch', detail: `missing:${key}` };
    }
    if (Math.abs(got - expected) > 0.051) {
      return {
        ok: false,
        reason: 'nutrition_mismatch',
        detail: `${key}: expected ${expected} got ${got}`,
      };
    }
  }
  return { ok: true };
}

export async function readBackNpfOffProductFields(input: {
  barcode: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffFieldReadback> {
  const env = input.env || process.env;
  const origin = publicOrigin(env);
  if (!origin) {
    return { available: false, retrievalFailed: true, ingredientsText: null, nutriments: {}, nutritionDataPer: null };
  }
  // Containment: only the official World OFF host.
  if (!officialOffWriteTarget(`${origin}/cgi/product_jqm2.pl`)) {
    return { available: false, retrievalFailed: true, ingredientsText: null, nutriments: {}, nutritionDataPer: null };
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
      };
    }
    const nutriments: Record<string, number> = {};
    for (const [key, value] of Object.entries(body.product.nutriments || {})) {
      if (typeof value === 'number' && Number.isFinite(value)) nutriments[key] = value;
    }
    return {
      available: true,
      retrievalFailed: false,
      ingredientsText:
        typeof body.product.ingredients_text === 'string' ? body.product.ingredients_text : null,
      nutriments,
      nutritionDataPer:
        typeof body.product.nutrition_data_per === 'string' ? body.product.nutrition_data_per : null,
    };
  } catch {
    return {
      available: false,
      retrievalFailed: true,
      ingredientsText: null,
      nutriments: {},
      nutritionDataPer: null,
    };
  }
}
