/**
 * Map NPF intake exclusive texts → existing EA fact shapes.
 * Origins / packet claims / certifications never enter OFF payloads.
 * Present-but-unsupported text fails closed (no silent drop).
 */

import { governedCertificationLabels } from '../truescan-src/contributions/certificationLane';
import {
  parseIntakeOriginsText,
  splitIntakeLines,
} from '../truescan-src/productIntake/handoffParse';
import type { EvidenceFactInput } from '../truescan-src/evidenceAuthority/types';
import type { ManualTextDraft } from '../truescan-src/evidenceAuthority/manualTextAsset';

export const NPF_EA_EXCLUSIVE_DOMAINS = [
  'origins',
  'packet_claims',
  'certifications',
] as const;

export const NPF_EA_ALL_PERMITTED_DOMAINS = [
  'ingredients_nutrition',
  ...NPF_EA_EXCLUSIVE_DOMAINS,
] as const;

export type NpfExclusiveTexts = {
  originsText: string | null;
  claimsText: string | null;
  certificationsText: string | null;
};

export type NpfExclusiveBuildResult =
  | {
      ok: true;
      drafts: ManualTextDraft[];
      facts: Omit<EvidenceFactInput, 'finalizedAssetId'>[];
    }
  | { ok: false; reason: string };

function unitIdFor(base: string, domain: string, index: number): string {
  return `${base}_${domain}_${index}`;
}

/**
 * Build exclusive-domain drafts/facts from captured intake text.
 * Empty fields → empty result (ok). Non-empty unsupported → fail.
 */
export function buildNpfExclusiveDomainUnits(input: {
  barcode: string;
  sessionId: string;
  unitIdBase: string;
  texts: NpfExclusiveTexts;
}): NpfExclusiveBuildResult {
  const drafts: ManualTextDraft[] = [];
  const facts: Omit<EvidenceFactInput, 'finalizedAssetId'>[] = [];
  const { barcode, sessionId, unitIdBase, texts } = input;

  const originsRaw = texts.originsText?.trim() || '';
  if (originsRaw) {
    const parsed = parseIntakeOriginsText(originsRaw);
    if (parsed.length === 0) {
      return { ok: false, reason: 'npf_ea_origins_text_unsupported' };
    }
    parsed.forEach((row, index) => {
      const unitId = unitIdFor(unitIdBase, 'origins', index);
      drafts.push({
        barcode,
        sessionId,
        unitId,
        domain: 'origins',
        statement: row.statement,
        originClaimType: row.claimType,
        originCountry: row.primaryCountry,
        ingredientSubject: row.ingredientSubject,
      });
      facts.push({
        domain: 'origins',
        unitId,
        exactWording: row.statement,
        claimValue: row.primaryCountry,
        originStructured: {
          claimType: row.claimType,
          primaryCountry: row.primaryCountry,
          countries: [row.primaryCountry],
          ingredientSubject: row.ingredientSubject,
        },
      });
    });
  }

  const claimsRaw = texts.claimsText?.trim() || '';
  if (claimsRaw) {
    const lines = splitIntakeLines(claimsRaw);
    if (lines.length === 0) {
      return { ok: false, reason: 'npf_ea_claims_text_unsupported' };
    }
    lines.forEach((line, index) => {
      const unitId = unitIdFor(unitIdBase, 'packet_claims', index);
      drafts.push({
        barcode,
        sessionId,
        unitId,
        domain: 'packet_claims',
        statement: line,
      });
      facts.push({
        domain: 'packet_claims',
        unitId,
        exactWording: line,
        claimValue: line,
      });
    });
  }

  const certsRaw = texts.certificationsText?.trim() || '';
  if (certsRaw) {
    const lines = splitIntakeLines(certsRaw);
    if (lines.length === 0) {
      return { ok: false, reason: 'npf_ea_certifications_text_unsupported' };
    }
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const labels = governedCertificationLabels(line);
      if (!labels || labels.length === 0) {
        return { ok: false, reason: `npf_ea_certifications_text_unsupported:${line.slice(0, 80)}` };
      }
      const unitId = unitIdFor(unitIdBase, 'certifications', index);
      drafts.push({
        barcode,
        sessionId,
        unitId,
        domain: 'certifications',
        statement: line,
        labelsTags: labels,
      });
      facts.push({
        domain: 'certifications',
        unitId,
        claimValue: line,
        exactWording: line,
        labelsTags: labels,
      });
    }
  }

  return { ok: true, drafts, facts };
}
