/**
 * NPF4 Instruction 018 — consolidated architectural correction guards.
 */

import * as fs from 'fs';
import * as path from 'path';
import { projectOffWriteFields } from '../../../../ingredientsNutrition/nutritionSchema';
import {
  assertIngredientsNutritionOffFieldsOnly,
} from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import {
  buildNpfExclusiveDomainUnits,
  NPF_EA_ALL_PERMITTED_DOMAINS,
} from '../../../../../backend/vercel/lib/npfExclusiveDomainAdmission';
import { mergeRenderedAdditives } from '../../../../s25/merge';

const ROOT = path.join(__dirname, '../../../../../');

describe('NPF4 Instruction 018 architectural correction', () => {
  it('reuses EA OFF projection keys only for ingredients/nutrition', () => {
    const fields = projectOffWriteFields({
      barcode: '9414125000103',
      ingredientsText: 'Wheat flour, emulsifier (322)',
      nutrition: {
        basis: 'per_100g',
        amounts: [
          { attribute: 'carbohydrates', value: 72.1, unit: 'g' },
          { attribute: 'energy-kj', value: 1500, unit: 'kJ' },
        ],
      },
    });
    expect(fields).not.toBeNull();
    expect(assertIngredientsNutritionOffFieldsOnly(fields!)).toEqual({ ok: true });
    expect(fields).not.toHaveProperty('origins');
    expect(fields).not.toHaveProperty('labels');
    expect(fields).not.toHaveProperty('allergens');
    expect(Object.keys(fields!).some((k) => k.includes('claim'))).toBe(false);
  });

  it('rejects exclusive-looking keys in OFF payload guard', () => {
    expect(
      assertIngredientsNutritionOffFieldsOnly({
        code: '9414125000103',
        ingredients_text: 'x',
        origins: 'New Zealand',
      })
    ).toEqual({
      ok: false,
      reason: 'rveel_exclusive_field_in_off_payload',
      keys: ['origins'],
    });
  });

  it('admits structured exclusive domains and fails closed on unsupported cert text', () => {
    const ok = buildNpfExclusiveDomainUnits({
      barcode: '9414125000103',
      sessionId: 'sess',
      unitIdBase: 'unit',
      texts: {
        originsText: 'Product of: New Zealand',
        claimsText: 'No artificial colours',
        certificationsText: null,
      },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.facts.map((f) => f.domain).sort()).toEqual(['origins', 'packet_claims']);
    }

    const badCert = buildNpfExclusiveDomainUnits({
      barcode: '9414125000103',
      sessionId: 'sess',
      unitIdBase: 'unit',
      texts: {
        originsText: null,
        claimsText: null,
        certificationsText: 'Definitely not a governed scheme',
      },
    });
    expect(badCert.ok).toBe(false);

    const empty = buildNpfExclusiveDomainUnits({
      barcode: '9414125000103',
      sessionId: 'sess',
      unitIdBase: 'unit',
      texts: { originsText: null, claimsText: null, certificationsText: null },
    });
    expect(empty.ok).toBe(true);
    if (empty.ok) expect(empty.facts).toEqual([]);
  });

  it('NPF authorization and intake issue the full permitted domain set', () => {
    const auth = fs.readFileSync(path.join(ROOT, 'backend/vercel/api/npf-authorize-ea.ts'), 'utf8');
    const intake = fs.readFileSync(path.join(ROOT, 'backend/vercel/api/product-intake.ts'), 'utf8');
    for (const domain of NPF_EA_ALL_PERMITTED_DOMAINS) {
      expect(auth).toContain(`'${domain}'`);
      expect(intake).toContain(`'${domain}'`);
    }
  });

  it('preserves bare-numeric additive safeguards on prevailing text', () => {
    const bare = mergeRenderedAdditives({
      firedBodyLedgerIds: [],
      ingredientsText: 'Wheat flour, wheat Cornflour 322, salt, sugar, 120, 160c, 500',
      additivesTags: [],
    });
    expect(bare.renderedAdditiveIds).toEqual([]);

    const classed = mergeRenderedAdditives({
      firedBodyLedgerIds: [],
      ingredientsText:
        'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500)',
      additivesTags: [],
    });
    expect(classed.renderedAdditiveIds.sort()).toEqual(['e120', 'e160c', 'e322', 'e500']);
  });

  it('NPF admission calls shared factory + dispatchPendingOff (no second writer)', () => {
    const admission = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/npfEaGovernedAdmission.ts'),
      'utf8'
    );
    const identity = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/npfOffIdentityTransport.ts'),
      'utf8'
    );
    expect(admission).toMatch(/createEvidenceAuthorityForPool/);
    expect(admission).toMatch(/assertIngredientsNutritionOffFieldsOnly/);
    // 020 F2: admission must not call dispatchPendingOff; off_fields track owns dispatch.
    expect(admission).not.toMatch(/dispatchPendingOff/);
    expect(identity).not.toMatch(/ingredients_text/);
    expect(identity).not.toMatch(/nutriment_/);
  });
});
