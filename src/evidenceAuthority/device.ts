import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBackendUrl } from '../config/backendConfig';
import { sha256Hex } from '../packetContribution/sha256';
import { getSession } from '../packetContribution/sessionStore';
import type { PacketContributionSession, PacketEvidenceUnit } from '../packetContribution/types';
import { governedCertificationLabels } from '../contributions/certificationLane';
import { expectedAuthorityEnv, rememberSnapshot } from './assessment';
import {
  beginRetryTrace,
  noteTransmitEnter,
  noteTransmitLeave,
  type ContributionTrace,
  type TraceRequestKind,
  type TraceRequestOutcome,
} from './contributionTrace';
import type { ManualTextDraft } from './manualTextAsset';
import { claimsAbsenceAttestationIdempotencyKey } from './packetAbsenceAttestationAsset';
import type { EvidenceFactInput, SharedEvidenceSnapshot, SubmissionOutcome } from './types';
import { classifyInterruptedResume, resumeMarkerFor } from '../evidenceImage/resumeGuard';
import type { EvidenceResumeMarker, InterruptedResumeRecord } from '../packetContribution/types';

const OUTBOX_KEY = '@rveel_evidence_outbox_v1';
/** The authority a credential or outbox row belongs to: environment plus backend origin. */
function authorityScope(): string {
  const env = expectedAuthorityEnv() ?? 'unset';
  const origin = getBackendUrl().replace(/\/$/, '').toLowerCase();
  return `${env}:${origin}`;
}

/** A credential is only valid at the authority that issued it. */
function credentialKey(): string {
  return `@rveel_evidence_contributor_credential_v2:${authorityScope()}`;
}
/**
 * Unscoped credential from builds before scoping. Its issuer is unknown, so it is only offered to
 * a read-only check and adopted when this authority accepts it. It holds the device's contributor
 * identity, so it is never deleted.
 */
const LEGACY_CREDENTIAL_KEY = '@rveel_evidence_contributor_credential_v1';
/** Raw bytes per request. Base64 of this stays inside one Vercel body. */
export const EVIDENCE_ASSET_CHUNK_BYTES = 256 * 1024;
/** A stalled authority request becomes durable outbox state instead of an open wait. */
const AUTHORITY_REQUEST_TIMEOUT_MS = 20000;

type AdmissionListener = (barcode: string, snapshot: SharedEvidenceSnapshot) => void;
const admissionListeners = new Set<AdmissionListener>();

export function subscribeEvidenceAdmission(listener: AdmissionListener): () => void {
  admissionListeners.add(listener);
  return () => {
    admissionListeners.delete(listener);
  };
}

function notifyEvidenceAdmission(barcode: string, snapshot: SharedEvidenceSnapshot): void {
  for (const listener of admissionListeners) listener(barcode, snapshot);
}

async function timedAuthorityFetch(
  trace: ContributionTrace | null,
  kind: TraceRequestKind,
  run: (signal: AbortSignal) => Promise<Response>
): Promise<{ response: Response | null; outcome: TraceRequestOutcome; status: number | null }> {
  const started = Date.now();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AUTHORITY_REQUEST_TIMEOUT_MS);
  let outcome: TraceRequestOutcome = 'network_error';
  let status: number | null = null;
  let response: Response | null = null;
  try {
    response = await run(controller.signal);
    status = response.status;
    outcome = response.ok ? 'ok' : 'http_error';
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    outcome = timedOut ? 'timeout' : name === 'AbortError' ? 'abort' : 'network_error';
  } finally {
    clearTimeout(timer);
    trace?.request({
      kind,
      durationMs: Date.now() - started,
      outcome,
      status,
      timeoutMs: AUTHORITY_REQUEST_TIMEOUT_MS,
    });
  }
  return { response, outcome, status };
}

type UnitRef = { unitId: string; revision: string };

type OutboxItem = {
  idempotencyKey: string;
  sessionId: string;
  barcode: string;
  unitRefs: UnitRef[];
  status: 'unsent' | 'acknowledged' | 'refused';
  createdAt: number;
  ceasedSubjectKeys?: string[];
  resumeInProgress?: EvidenceResumeMarker;
  interruptedResume?: InterruptedResumeRecord;
  /**
   * authorityScope() when the batch was created. A row is only ever sent to that authority;
   * rows without it predate scoping and are never sent.
   */
  authority?: string;
};

export type SubmissionResumeAttention = {
  idempotencyKey: string;
  sessionId: string;
  interruptedAt: number;
  attempt: number;
};

export type AuthorityTransmitResult = {
  admitted: boolean;
  admittedUnitIds: string[];
  pendingOutbox: boolean;
  /** Reviewed facts are held until the private image is verified. This is not admission. */
  pendingImage?: boolean;
  snapshot: SharedEvidenceSnapshot | null;
  /** Authority error code or refusal status, for truthful consumer notices. Never a secret. */
  failureReason?: string;
};

function randomKey(): string {
  const bytes = new Uint8Array(16);
  const cryptoRef = globalThis.crypto;
  if (cryptoRef?.getRandomValues) cryptoRef.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

export function splitAssetChunks(bytes: Uint8Array, chunkBytes = EVIDENCE_ASSET_CHUNK_BYTES): Uint8Array[] {
  if (!bytes.length) return [];
  const parts: Uint8Array[] = [];
  for (let index = 0; index < bytes.length; index += chunkBytes) {
    parts.push(bytes.subarray(index, Math.min(bytes.length, index + chunkBytes)));
  }
  return parts;
}

function sameRefs(left: UnitRef[], right: UnitRef[]): boolean {
  if (left.length !== right.length) return false;
  const key = (ref: UnitRef) => `${ref.unitId}:${ref.revision}`;
  const wanted = new Set(right.map(key));
  return left.every((ref) => wanted.has(key(ref)));
}

export type TransmissionReadiness = 'ready' | 'pending_image' | 'blocked';

/** A stale or unfinalisable unit must not decide the fate of a unit that can be sent now. */
export function transmissionReadiness(
  session: PacketContributionSession,
  unit: PacketEvidenceUnit,
  cohort: PacketEvidenceUnit[]
): TransmissionReadiness {
  const sourceId = unit.support?.sourceAssetId || '';
  const source = (session.sourceAssets || []).find((asset) => asset.assetId === sourceId);
  if (source?.imagePhase === 'available' && source.remoteAssetId) return 'ready';
  if (source && (source.imagePhase || (source.privateKey || '').startsWith('packet/'))) return 'pending_image';
  const related = cohort.filter((item) => (item.support?.sourceAssetId || '') === sourceId);
  const manualText =
    related.length === 1 &&
    related[0].origin === 'manual' &&
    related[0].packetAbsenceAffirmation !== true &&
    sourceId.startsWith('manual-text:');
  return manualText ? 'ready' : 'blocked';
}

/** A failed attempt leaves the reviewed unit in the session. A retry must send that unit, not a second copy. */
export function reusableReviewedUnit(
  units: PacketEvidenceUnit[],
  acknowledged: ReadonlySet<string>,
  domain: PacketEvidenceUnit['domain'],
  statement: string
): PacketEvidenceUnit | undefined {
  const text = statement.trim();
  if (!text) return undefined;
  return units.find(
    (unit) =>
      unit.status === 'reviewed' &&
      unit.domain === domain &&
      (unit.statement || '').trim() === text &&
      unit.packetAbsenceAffirmation !== true &&
      !acknowledged.has(`${unit.unitId}:${unitRevision(unit)}`)
  );
}

export async function acknowledgedUnitRevisions(): Promise<Set<string>> {
  const items = await readOutbox();
  return new Set(
    items
      .filter((item) => item.status === 'acknowledged')
      .flatMap((item) => item.unitRefs || [])
      .map((ref) => `${ref.unitId}:${ref.revision}`)
  );
}

export function unitRevision(unit: PacketEvidenceUnit): string {
  return sha256Hex(
    new TextEncoder().encode(
      JSON.stringify({
        unitId: unit.unitId,
        domain: unit.domain,
        section: unit.section ?? null,
        statement: unit.statement,
        correctionText: unit.correctionText ?? null,
        packetAbsence: unit.packetAbsenceAffirmation === true,
        nutritionBasis: unit.nutritionBasis ?? null,
        nutritionAmounts: unit.nutritionAmounts ?? null,
        originClaimType: unit.originClaimType ?? null,
        originCountry: unit.originCountry ?? null,
        originCountries: unit.originCountries ?? null,
        originPercentage: unit.originPercentage ?? null,
        originPercentageQualifier: unit.originPercentageQualifier ?? null,
        originQualification: unit.originQualification ?? null,
        ingredientSubject: unit.ingredientSubject ?? null,
        support: unit.support,
      })
    )
  );
}

async function readOutbox(): Promise<OutboxItem[]> {
  const raw = await AsyncStorage.getItem(OUTBOX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as OutboxItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeOutbox(items: OutboxItem[]): Promise<void> {
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
}

async function patchOutbox(
  idempotencyKey: string,
  patch: { resumeInProgress?: OutboxItem['resumeInProgress'] | null; interruptedResume?: InterruptedResumeRecord | null }
): Promise<void> {
  const items = await readOutbox();
  await writeOutbox(
    items.map((item) => {
      if (item.idempotencyKey !== idempotencyKey) return item;
      const next: OutboxItem = { ...item };
      if ('resumeInProgress' in patch) {
        if (patch.resumeInProgress) next.resumeInProgress = patch.resumeInProgress;
        else delete next.resumeInProgress;
      }
      if ('interruptedResume' in patch) {
        if (patch.interruptedResume) next.interruptedResume = patch.interruptedResume;
        else delete next.interruptedResume;
      }
      return next;
    })
  );
}

export async function listUnsentSubmissions(): Promise<OutboxItem[]> {
  const scope = authorityScope();
  return (await readOutbox()).filter(
    (item) => item.status === 'unsent' && item.unitRefs?.length && item.authority === scope
  );
}

function provenanceFor(
  session: PacketContributionSession,
  unit: PacketEvidenceUnit,
  finalizedAssetIds: ReadonlyMap<string, string>
): Pick<EvidenceFactInput, 'finalizedAssetId' | 'companionFinalizedAssetIds' | 'derivedAssetId' | 'region' | 'machineRunId' | 'unitId'> {
  const support = unit.support;
  const derived =
    support.coverage === 'region'
      ? session.derivedAssets.find((asset) => asset.derivedAssetId === support.derivedAssetId)
      : undefined;
  const region = derived?.transform.kind === 'region' ? derived.transform : undefined;
  const companions = (unit.companionSourceAssetIds || [])
    .map((assetId) => finalizedAssetIds.get(assetId))
    .filter((assetId): assetId is string => !!assetId);
  return {
    unitId: unit.unitId,
    machineRunId: unit.extractionRunId || undefined,
    finalizedAssetId: finalizedAssetIds.get(support.sourceAssetId),
    ...(companions.length > 0 ? { companionFinalizedAssetIds: companions } : {}),
    derivedAssetId: support.coverage === 'region' ? support.derivedAssetId : undefined,
    region: region ? { x: region.x, y: region.y, width: region.width, height: region.height } : undefined,
  };
}

export function evidenceFactsForUnits(
  session: PacketContributionSession,
  units: PacketEvidenceUnit[],
  finalizedAssetIds: ReadonlyMap<string, string>
): EvidenceFactInput[] {
  return units.flatMap((unit) => factsFromUnit(session, unit, provenanceFor(session, unit, finalizedAssetIds)));
}

function factsFromUnit(
  session: PacketContributionSession,
  unit: PacketEvidenceUnit,
  provenance: Pick<EvidenceFactInput, 'finalizedAssetId' | 'derivedAssetId' | 'region' | 'machineRunId' | 'unitId'>
): EvidenceFactInput[] {
  if (unit.domain === 'ingredients_nutrition') {
    return [
      {
        ...provenance,
        domain: 'ingredients_nutrition',
        variantKey: session.variantKey,
        ingredientsText: unit.section === 'nutrition' ? undefined : unit.statement,
        nutriments: unit.section === 'nutrition' ? unit.nutritionAmounts : undefined,
        nutritionBasis: unit.nutritionBasis,
      },
    ];
  }
  if (unit.domain === 'packet_claims' && unit.packetAbsenceAffirmation === true) {
    return [{ ...provenance, domain: 'packet_claims', packetAbsence: true, variantKey: session.variantKey }];
  }
  if (unit.domain === 'packet_claims') {
    return [
      {
        ...provenance,
        domain: 'packet_claims',
        exactWording: unit.statement,
        claimValue: unit.statement,
        variantKey: session.variantKey,
      },
    ];
  }
  if (unit.domain === 'origins' && unit.originClaimType && unit.originClaimType !== 'other') {
    return [
      {
        ...provenance,
        domain: 'origins',
        ...(unit.statement.trim() ? { exactWording: unit.statement.trim() } : {}),
        claimValue: unit.originCountry || unit.ingredientSubject || unit.statement,
        variantKey: session.variantKey,
        originStructured: {
          claimType: unit.originClaimType,
          primaryCountry: unit.originCountry?.trim() || '',
          countries: unit.originCountries,
          ingredientSubject: unit.ingredientSubject,
          ingredientOriginPercentage: unit.originPercentage,
          percentageQualifier: unit.originPercentageQualifier,
          originQualification: unit.originQualification,
          originQualifications: unit.originQualifications,
          percentageNotStated: unit.percentageNotStated === true,
        },
      },
    ];
  }
  if (unit.domain === 'certifications' && unit.statement.trim()) {
    const identity = unit.statement.trim();
    const literal = unit.packetLiteral?.trim() || identity;
    const labelsTags = governedCertificationLabels(identity);
    return [
      {
        ...provenance,
        domain: 'certifications',
        claimValue: identity,
        exactWording: literal,
        ...(labelsTags ? { labelsTags } : {}),
        ...(unit.productionCertificationId ? { certificationId: unit.productionCertificationId } : {}),
        ...(unit.certificationScope ? { certificationScope: unit.certificationScope } : {}),
        ...(unit.certificationScopeSubject ? { certificationScopeSubject: unit.certificationScopeSubject } : {}),
        variantKey: session.variantKey,
      },
    ];
  }
  return [];
}

function authorityUrl(): string {
  return `${getBackendUrl().replace(/\/$/, '')}/api/evidence-authority`;
}

/** Acceptance guard only. The server still stamps environment and epoch. */
async function targetAuthorityAccepted(trace: ContributionTrace | null): Promise<boolean> {
  const expected = expectedAuthorityEnv();
  if (!expected) {
    trace?.mark('authority_check_end', 'failed');
    return false;
  }
  trace?.mark('authority_check_begin');
  const result = await timedAuthorityFetch(trace, 'authority_env', (signal) =>
    fetch(authorityUrl(), { method: 'GET', signal, headers: trace?.headers() })
  );
  trace?.flush('authority_check');
  if (!result.response || result.outcome !== 'ok') {
    trace?.mark('authority_check_end', result.outcome === 'ok' ? 'failed' : result.outcome);
    return false;
  }
  try {
    const body = (await result.response.json()) as { authorityEnv?: string };
    const accepted = body.authorityEnv === expected;
    trace?.mark('authority_check_end', accepted ? 'ok' : 'failed');
    return accepted;
  } catch {
    trace?.mark('authority_check_end', 'failed');
    return false;
  }
}

export async function contributorCredential(trace: ContributionTrace | null): Promise<string> {
  return credentialToken(trace);
}

/**
 * Returns only a credential already bound to this authority scope (cache / founder
 * dev token / adopted legacy). Does not call issue-credential.
 */
export async function existingContributorCredential(): Promise<string | null> {
  const existing = await AsyncStorage.getItem(credentialKey());
  if (existing) return existing;
  const founderDevToken =
    typeof __DEV__ !== 'undefined' && __DEV__
      ? String(process.env.EXPO_PUBLIC_FOUNDER_DEV_CREDENTIAL_TOKEN || '').trim()
      : '';
  if (founderDevToken.length >= 32) {
    await AsyncStorage.setItem(credentialKey(), founderDevToken);
    return founderDevToken;
  }
  return adoptLegacyCredential();
}

/**
 * Drops the scoped cached credential and re-issues via the approved
 * Evidence Authority issue-credential procedure for the active backend.
 * Does not delete the legacy unscoped identity key.
 */
export async function refreshContributorCredential(
  trace: ContributionTrace | null
): Promise<string> {
  await AsyncStorage.removeItem(credentialKey());
  return credentialToken(trace);
}

export type ClaimsAbsenceAttestationResult = {
  status: 'admitted' | 'rejected' | 'pending' | 'error';
  snapshot: SharedEvidenceSnapshot | null;
  reason?: string;
};

/**
 * FM-03R: submit a photo-free Claims packet-absence user attestation directly.
 * Does not open capture, gallery, or the guided contribution form.
 */
export async function submitClaimsAbsenceAttestation(input: {
  barcode: string;
  variantKey?: string;
  /** When set, refuse if the live product identity no longer matches. */
  expectedBarcode?: string;
  trace?: ContributionTrace;
}): Promise<ClaimsAbsenceAttestationResult> {
  const barcode = input.barcode.trim();
  const expected = (input.expectedBarcode || barcode).trim();
  if (!barcode || barcode !== expected) {
    return { status: 'error', snapshot: null, reason: 'barcode_mismatch' };
  }
  if (!/^\d{8,14}$/.test(barcode)) {
    return { status: 'error', snapshot: null, reason: 'barcode_invalid' };
  }
  const active = input.trace ?? beginRetryTrace();
  try {
    if (!(await targetAuthorityAccepted(active))) {
      return { status: 'error', snapshot: null, reason: 'authority_env_rejected' };
    }
    const token = await credentialToken(active);
    // Decode contributor id from credential is server-side only; idempotency uses token hash fragment.
    const contributorKey = sha256Hex(new TextEncoder().encode(token)).slice(0, 24);
    const finalizeResponse = await postAuthority(
      token,
      {
        action: 'finalize-packet-absence-attestation',
        barcode,
        ...(input.variantKey ? { variantKey: input.variantKey } : {}),
      },
      active,
      'finalize_packet_absence_attestation'
    );
    if (!finalizeResponse.ok) {
      let reason = 'attestation_not_finalized';
      try {
        const body = (await finalizeResponse.json()) as { reason?: string; error?: string };
        reason = body.reason || body.error || reason;
      } catch {
        /* keep default */
      }
      return { status: 'rejected', snapshot: null, reason };
    }
    const finalized = (await finalizeResponse.json()) as { assetId?: string };
    if (!finalized.assetId) {
      return { status: 'rejected', snapshot: null, reason: 'attestation_not_finalized' };
    }
    const idempotencyKey = claimsAbsenceAttestationIdempotencyKey(barcode, contributorKey);
    const submitResponse = await postAuthority(
      token,
      {
        action: 'submit',
        idempotencyKey,
        barcode,
        facts: [
          {
            domain: 'packet_claims',
            packetAbsence: true,
            variantKey: input.variantKey,
            finalizedAssetId: finalized.assetId,
            unitId: `attestation-${contributorKey}`,
          },
        ],
      },
      active,
      'submit'
    );
    if (!submitResponse.ok) {
      return { status: 'pending', snapshot: null, reason: 'submit_http_error' };
    }
    const body = (await submitResponse.json()) as { outcome?: SubmissionOutcome; success?: boolean };
    const outcome = body.outcome;
    const snapshot = outcome?.snapshot ?? null;
    if (outcome?.status === 'admitted' && snapshot) {
      await rememberSnapshot(snapshot);
      notifyEvidenceAdmission(barcode, snapshot);
      return { status: 'admitted', snapshot };
    }
    if (outcome?.status === 'rejected') {
      return { status: 'rejected', snapshot, reason: 'submission_rejected' };
    }
    return {
      status: outcome?.status === 'admitted' ? 'admitted' : 'pending',
      snapshot,
      reason: outcome?.status,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'attestation_failed';
    return { status: 'error', snapshot: null, reason };
  } finally {
    active.flush('claims_absence_attestation');
  }
}

export async function postContributorAction(
  token: string,
  body: Record<string, unknown>,
  trace: ContributionTrace | null,
  kind: TraceRequestKind
): Promise<Response> {
  return postAuthority(token, body, trace, kind);
}

async function credentialToken(trace: ContributionTrace | null): Promise<string> {
  trace?.mark('credential_begin');
  const existing = await existingContributorCredential();
  if (existing) {
    trace?.mark('credential_end', 'cache_hit');
    return existing;
  }
  const result = await timedAuthorityFetch(trace, 'issue_credential', (signal) =>
    fetch(authorityUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(trace?.headers() ?? {}) },
      body: JSON.stringify({ action: 'issue-credential' }),
      signal,
    })
  );
  trace?.flush('credential');
  if (!result.response || result.outcome !== 'ok') {
    trace?.mark('credential_end', result.outcome === 'ok' ? 'failed' : result.outcome);
    throw new Error('contributor_credential_unavailable');
  }
  const body = (await result.response.json()) as { token?: string; contributorId?: string };
  if (!body.token) {
    trace?.mark('credential_end', 'failed');
    throw new Error('contributor_credential_unavailable');
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__ && body.contributorId) {
    // Id only — founder adds it to RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST on the server.
    console.info('[EvidenceAuthority] contributorId for allowlist:', body.contributorId);
  }
  await AsyncStorage.setItem(credentialKey(), body.token);
  trace?.mark('credential_end', 'cache_miss');
  return body.token;
}

async function adoptLegacyCredential(): Promise<string | null> {
  const legacy = await AsyncStorage.getItem(LEGACY_CREDENTIAL_KEY);
  if (!legacy) return null;
  // The agreement read authenticates the Bearer before it validates the query, so 400 means accepted.
  const probe = await timedAuthorityFetch(null, 'issue_credential', (signal) =>
    fetch(`${getBackendUrl().replace(/\/$/, '')}/api/community-agreement?barcode=&cardGroup=`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${legacy}` },
      signal,
    })
  );
  if (probe.status === null || probe.status >= 500) throw new Error('contributor_credential_unavailable');
  if (probe.status !== 400 && (probe.status < 200 || probe.status >= 300)) return null;
  await AsyncStorage.setItem(credentialKey(), legacy);
  return legacy;
}

async function postAuthority(
  token: string,
  body: Record<string, unknown>,
  trace: ContributionTrace | null,
  kind: TraceRequestKind
): Promise<Response> {
  const result = await timedAuthorityFetch(trace, kind, (signal) =>
    fetch(authorityUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(trace?.headers() ?? {}),
      },
      body: JSON.stringify(body),
      signal,
    })
  );
  trace?.flush(kind);
  if (!result.response) throw new Error(result.outcome);
  return result.response;
}

async function finalizeManualTextAsset(
  token: string,
  session: PacketContributionSession,
  unit: PacketEvidenceUnit,
  trace: ContributionTrace | null
): Promise<string> {
  const labels = unit.domain === 'certifications' ? governedCertificationLabels(unit.statement) : undefined;
  const draft: ManualTextDraft = {
    barcode: session.barcode,
    variantKey: session.variantKey,
    sessionId: session.sessionId,
    unitId: unit.unitId,
    domain: unit.domain as ManualTextDraft['domain'],
    statement: unit.statement,
    ingredientsText: unit.domain === 'ingredients_nutrition' && unit.section !== 'nutrition' ? unit.statement : undefined,
    nutritionBasis: unit.nutritionBasis,
    nutritionAmounts: unit.nutritionAmounts,
    originClaimType: unit.originClaimType,
    originCountry: unit.originCountry,
    originCountries: unit.originCountries,
    originPercentage: unit.originPercentage,
    originPercentageQualifier: unit.originPercentageQualifier,
    originQualification: unit.originQualification,
    originQualifications: unit.originQualifications,
    percentageNotStated: unit.percentageNotStated === true,
    ingredientSubject: unit.ingredientSubject,
    labelsTags: labels,
    packetAbsence: unit.packetAbsenceAffirmation === true,
    ...(unit.domain === 'certifications' && unit.productionCertificationId
      ? { certificationId: unit.productionCertificationId }
      : {}),
    ...(unit.domain === 'certifications' && unit.packetLiteral?.trim()
      ? { observedWording: unit.packetLiteral.trim() }
      : {}),
  };
  const response = await postAuthority(token, {
    action: 'finalize-manual-text',
    barcode: draft.barcode,
    variantKey: draft.variantKey,
    sessionId: draft.sessionId,
    unitId: draft.unitId,
    domain: draft.domain,
    statement: draft.statement,
    ingredientsText: draft.ingredientsText,
    nutritionBasis: draft.nutritionBasis,
    nutritionAmounts: draft.nutritionAmounts,
    originClaimType: draft.originClaimType,
    originCountry: draft.originCountry,
    originCountries: draft.originCountries,
    originPercentage: draft.originPercentage,
    originPercentageQualifier: draft.originPercentageQualifier,
    originQualification: draft.originQualification,
    originQualifications: draft.originQualifications,
    percentageNotStated: draft.percentageNotStated === true,
    ingredientSubject: draft.ingredientSubject,
    labelsTags: draft.labelsTags,
    packetAbsence: draft.packetAbsence,
    certificationId: draft.certificationId,
    observedWording: draft.observedWording,
  }, trace, 'finalize_manual_text');
  if (!response.ok) throw new Error(await authorityErrorCode(response, 'manual_text_not_finalized'));
  const body = (await response.json()) as { assetId?: string };
  if (!body.assetId) throw new Error('manual_text_not_finalized');
  return body.assetId;
}

/**
 * `unitIds` limits the batch to the units the consumer reviewed for this send. Without it every
 * reviewed, unacknowledged unit in the session is eligible.
 */
export async function transmitSessionToAuthority(
  sessionId: string,
  trace?: ContributionTrace,
  ceasedSubjectKeys?: string[],
  unitIds?: readonly string[]
): Promise<AuthorityTransmitResult> {
  const none: AuthorityTransmitResult = { admitted: false, admittedUnitIds: [], pendingOutbox: false, snapshot: null };
  const active = trace ?? beginRetryTrace();
  noteTransmitEnter(active);
  try {
    return await transmitSession(sessionId, active, none, ceasedSubjectKeys, unitIds);
  } finally {
    noteTransmitLeave(active);
    active.flush('transmit_leave');
  }
}

/** Removal of the last prevailing subject has no new fact. The closure still withdraws it. */
export async function transmitPrevailingClosure(
  barcode: string,
  ceasedSubjectKeys: string[],
  trace?: ContributionTrace
): Promise<AuthorityTransmitResult> {
  const none: AuthorityTransmitResult = { admitted: false, admittedUnitIds: [], pendingOutbox: false, snapshot: null };
  const keys = [...new Set(ceasedSubjectKeys.map((key) => key.trim()).filter((key) => key.length > 0))];
  if (!barcode || keys.length === 0) return none;
  const active = trace ?? beginRetryTrace();
  try {
    if (!(await targetAuthorityAccepted(active))) return none;
    const token = await credentialToken(active);
    const response = await postAuthority(
      token,
      {
        action: 'submit',
        idempotencyKey: randomKey(),
        barcode,
        facts: [],
        ceasedSubjectKeys: keys,
      },
      active,
      'submit'
    );
    if (!response.ok) return { ...none, pendingOutbox: true };
    const body = (await response.json()) as { outcome?: SubmissionOutcome };
    const snapshot = body.outcome?.snapshot ?? null;
    if (body.outcome?.status === 'admitted' && snapshot) {
      await rememberSnapshot(snapshot);
      notifyEvidenceAdmission(barcode, snapshot);
      return { admitted: true, admittedUnitIds: [], pendingOutbox: false, snapshot };
    }
    return { ...none, snapshot };
  } catch {
    return { ...none, pendingOutbox: true };
  } finally {
    active.flush('closure_leave');
  }
}

async function transmitSession(
  sessionId: string,
  trace: ContributionTrace,
  none: AuthorityTransmitResult,
  ceasedSubjectKeys?: string[],
  unitIds?: readonly string[]
): Promise<AuthorityTransmitResult> {
  const session = await getSession(sessionId);
  if (!session) return none;
  const scope = authorityScope();
  const items = await readOutbox();
  const acknowledged = new Set(
    items
      .filter((item) => item.status === 'acknowledged')
      .flatMap((item) => item.unitRefs || [])
      .map((ref) => `${ref.unitId}:${ref.revision}`)
  );
  const wanted = unitIds ? new Set(unitIds) : null;
  const pendingUnits = session.units.filter(
    (unit) =>
      unit.status === 'reviewed' &&
      (!wanted || wanted.has(unit.unitId)) &&
      !acknowledged.has(`${unit.unitId}:${unitRevision(unit)}`)
  );
  if (pendingUnits.length === 0) return none;
  // Authority env guard before readiness/outbox so unset/mismatch fail closed (no false retryable outbox).
  if (!(await targetAuthorityAccepted(trace))) return none;
  const sendable = pendingUnits.filter((unit) => transmissionReadiness(session, unit, pendingUnits) === 'ready');
  const waitingOnImage = pendingUnits.some((unit) => transmissionReadiness(session, unit, pendingUnits) === 'pending_image');
  if (sendable.length === 0) {
    trace.mark('finalisation_end', waitingOnImage ? 'pending_source' : 'failed');
    return waitingOnImage ? { ...none, pendingOutbox: true, pendingImage: true } : { ...none, pendingOutbox: true };
  }
  trace.setDomains(sendable.map((unit) => unit.domain));
  const unitRefs = sendable.map((unit) => ({ unitId: unit.unitId, revision: unitRevision(unit) }));
  let item = items.find(
    (row) =>
      row.sessionId === sessionId &&
      row.status === 'unsent' &&
      row.authority === scope &&
      sameRefs(row.unitRefs || [], unitRefs)
  );
  if (!item) {
    item = {
      idempotencyKey: randomKey(),
      sessionId,
      barcode: session.barcode,
      unitRefs,
      ceasedSubjectKeys: ceasedSubjectKeys && ceasedSubjectKeys.length > 0 ? ceasedSubjectKeys : undefined,
      status: 'unsent',
      createdAt: Date.now(),
      authority: scope,
    };
    items.push(item);
    await writeOutbox(items);
  }
  if (ceasedSubjectKeys && ceasedSubjectKeys.length > 0) {
    item.ceasedSubjectKeys = ceasedSubjectKeys;
    await writeOutbox(items);
  }
  const sourceIds = [
    ...new Set(
      sendable.flatMap((unit) => [unit.support.sourceAssetId, ...(unit.companionSourceAssetIds || [])])
    ),
  ];
  const finalized = new Map<string, string>();
  try {
    const token = await credentialToken(trace);
    trace.mark('finalisation_begin');
    for (const sourceId of sourceIds) {
      const source = session.sourceAssets.find((asset) => asset.assetId === sourceId);
      if (source?.imagePhase === 'available' && source.remoteAssetId) {
        finalized.set(sourceId, source.remoteAssetId);
        continue;
      }
      if (source && (source.imagePhase || source.privateKey.startsWith('packet/'))) {
        trace.mark('finalisation_end', 'pending_source');
        return { ...none, pendingOutbox: true, pendingImage: true };
      }
      const related = sendable.filter((unit) => unit.support.sourceAssetId === sourceId);
      const manualOnly =
        related.length === 1 &&
        related[0].origin === 'manual' &&
        related[0].packetAbsenceAffirmation !== true &&
        related[0].support.sourceAssetId.startsWith('manual-text:');
      if (!manualOnly) {
        trace.mark('finalisation_end', 'failed');
        return { ...none, pendingOutbox: true };
      }
      finalized.set(sourceId, await finalizeManualTextAsset(token, session, related[0], trace));
    }
    trace.mark('finalisation_end', 'ok');
    const facts = evidenceFactsForUnits(session, sendable, finalized);
    if (facts.length === 0 || facts.some((fact) => !fact.finalizedAssetId)) {
      return { ...none, pendingOutbox: true };
    }
    trace.mark('submit_request_begin');
    const submitBody = {
      action: 'submit',
      idempotencyKey: item.idempotencyKey,
      barcode: session.barcode,
      facts,
      ...(item.ceasedSubjectKeys && item.ceasedSubjectKeys.length > 0
        ? { ceasedSubjectKeys: item.ceasedSubjectKeys }
        : {}),
    };
    let attempt = await submitOnce(token, submitBody, trace);
    if (!('body' in attempt) && attempt.retryable) {
      // The authority may have admitted before the response was lost. It returns the stored
      // outcome for a repeated idempotency key, so one replay reports what actually happened.
      trace.mark('submit_replay_begin');
      attempt = await submitOnce(token, submitBody, trace);
    }
    if (!('body' in attempt)) {
      trace.mark('snapshot_received', 'http_error');
      return { ...none, pendingOutbox: true, failureReason: attempt.failureReason };
    }
    const body = attempt.body;
    const snapshot = body.outcome?.snapshot ?? null;
    const admittedUnitIds = body.outcome?.admittedUnitIds || [];
    if (body.outcome?.status === 'admitted' && admittedUnitIds.length > 0 && snapshot) {
      trace.mark('snapshot_received', 'admitted');
      await rememberSnapshot(snapshot);
      item.status = 'acknowledged';
      item.unitRefs = unitRefs.filter((ref) => admittedUnitIds.includes(ref.unitId));
      const refused = unitRefs.filter((ref) => !admittedUnitIds.includes(ref.unitId));
      if (refused.length > 0) {
        items.push({
          idempotencyKey: randomKey(),
          sessionId,
          barcode: session.barcode,
          unitRefs: refused,
          status: 'refused',
          createdAt: Date.now(),
        });
      }
      await writeOutbox(items);
      notifyEvidenceAdmission(session.barcode, snapshot);
      return { admitted: true, admittedUnitIds, pendingOutbox: false, snapshot };
    }
    if (body.outcome && body.outcome.status !== 'admitted' && body.outcome.status !== 'pending_source') {
      item.status = 'refused';
      await writeOutbox(items);
    }
    trace.mark('snapshot_received', 'refused');
    return {
      admitted: false,
      admittedUnitIds: [],
      pendingOutbox: item.status === 'unsent',
      snapshot,
      failureReason: body.outcome?.status,
    };
  } catch (error) {
    trace.mark('submit_failed', 'failed');
    return { ...none, pendingOutbox: true, failureReason: error instanceof Error ? error.message : undefined };
  }
}

type SubmitAttempt =
  | { body: { outcome?: SubmissionOutcome } }
  | { failureReason: string; retryable: boolean };

async function authorityErrorCode(response: Response, fallback: string): Promise<string> {
  try {
    const errBody = (await response.json()) as { error?: string; reason?: string };
    return errBody.error || errBody.reason || fallback;
  } catch {
    return fallback;
  }
}

async function submitOnce(
  token: string,
  submitBody: Record<string, unknown>,
  trace: ContributionTrace
): Promise<SubmitAttempt> {
  try {
    const response = await postAuthority(token, submitBody, trace, 'submit');
    if (!response.ok) {
      return {
        failureReason: await authorityErrorCode(response, 'submit_http_error'),
        retryable: response.status >= 500,
      };
    }
    return { body: (await response.json()) as { outcome?: SubmissionOutcome } };
  } catch (error) {
    return { failureReason: error instanceof Error ? error.message : 'submit_failed', retryable: true };
  }
}

export async function listSubmissionResumeAttention(): Promise<SubmissionResumeAttention[]> {
  const scope = authorityScope();
  return (await readOutbox())
    .filter(
      (item) =>
        item.status === 'unsent' && item.interruptedResume?.step === 'submission' && item.authority === scope
    )
    .map((item) => ({
      idempotencyKey: item.idempotencyKey,
      sessionId: item.sessionId,
      interruptedAt: item.interruptedResume?.interruptedAt || item.createdAt,
      attempt: item.interruptedResume?.attempt || 0,
    }));
}

/** One manual send after automatic resume has parked the batch. The outbox row and its refs stay. */
export async function retryParkedEvidenceSubmission(idempotencyKey: string): Promise<void> {
  const scope = authorityScope();
  const item = (await readOutbox()).find(
    (row) => row.idempotencyKey === idempotencyKey && row.interruptedResume && row.authority === scope
  );
  if (!item) return;
  await patchOutbox(idempotencyKey, {
    interruptedResume: null,
    resumeInProgress: resumeMarkerFor('submission', 1, Date.now()),
  });
  try {
    await transmitSessionToAuthority(item.sessionId, undefined, item.ceasedSubjectKeys, batchUnitIds(item));
  } finally {
    await patchOutbox(idempotencyKey, { resumeInProgress: null });
  }
}

function batchUnitIds(item: OutboxItem): string[] {
  return (item.unitRefs || []).map((ref) => ref.unitId);
}

let submissionRetrying = false;
let submissionRetryAgain = false;

async function retryUnsentEvidenceSubmissionsOnce(): Promise<void> {
  const unsent = await listUnsentSubmissions();
  const runnable: OutboxItem[] = [];
  for (const item of unsent) {
    if (item.interruptedResume) continue;
    let attempt = 1;
    if (item.resumeInProgress) {
      const decision = classifyInterruptedResume(item.resumeInProgress, Date.now());
      if (!decision.resume) {
        await patchOutbox(item.idempotencyKey, { resumeInProgress: null, interruptedResume: decision.park });
        continue;
      }
      attempt = decision.marker.attempt;
    }
    await patchOutbox(item.idempotencyKey, {
      resumeInProgress: resumeMarkerFor('submission', attempt, Date.now()),
    });
    runnable.push(item);
  }
  try {
    for (const item of runnable) {
      await transmitSessionToAuthority(item.sessionId, undefined, item.ceasedSubjectKeys, batchUnitIds(item));
    }
  } finally {
    for (const item of runnable) {
      await patchOutbox(item.idempotencyKey, { resumeInProgress: null });
    }
  }
}

/** Retry completed unsent batches. Does not require the contribution modal. */
export async function retryUnsentEvidenceSubmissions(): Promise<void> {
  if (submissionRetrying) {
    submissionRetryAgain = true;
    return;
  }
  submissionRetrying = true;
  try {
    do {
      submissionRetryAgain = false;
      await retryUnsentEvidenceSubmissionsOnce();
    } while (submissionRetryAgain);
  } finally {
    submissionRetrying = false;
  }
}
