/**
 * Implementation evidence for the Wave 4A shared evidence authority.
 * These tests exercise the authority service. They are not independent QA.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { isAssessmentEligibleForReceiver } from '../../../contributions/admissionContract';
import { upsertLocalEvidence } from '../../../contributions/evidenceStore';
import { createPendingEvidence } from '../../../contributions/lifecycle';
import {
  selectAdmittedPacketAbsence,
  selectPrevailingPacketClaims,
} from '../../../claims/packetClaimReceiver';
import { stampCoreTruthAuthority } from '../../../config/coreTruthProductCacheAuthority';
import {
  EvidenceAuthority,
  MAX_EVIDENCE_ORIGINAL_BYTES,
  liveOffNetworkWriteAllowed,
} from '../../../evidenceAuthority/authority';
import {
  SNAPSHOT_CACHE_MAX_AGE_MS,
  loadAuthoritativeAssessment,
  projectSnapshotForAssessment,
  rememberSnapshot,
} from '../../../evidenceAuthority/assessment';
import {
  evidenceFactsForUnits,
  retryUnsentEvidenceSubmissions,
  transmitSessionToAuthority,
  unitRevision,
} from '../../../evidenceAuthority/device';
import { MemoryAuthorityStore } from '../../../evidenceAuthority/memoryStore';
import { EVIDENCE_AUTHORITY_SCHEMA_SQL } from '../../../evidenceAuthority/schemaSql';
import { assertEvidenceAuthoritySchemaReady } from '../../../evidenceAuthority/schemaReady';
import { SCHEMA_IDENTITY_GAPS } from '../../../evidenceAuthority/subjects';
import type { EvidenceFactInput } from '../../../evidenceAuthority/types';
import { selectPrevailingOriginFacts } from '../../../origins/governedFacts';
import { calculateEthicsPillar } from '../../../lib/truscoreEngine/pillars/ethicsPillar';
import { calculateOpenPillar } from '../../../lib/truscoreEngine/pillars/openPillar';
import { publishBodyPillar } from '../../../lib/rateability/bodyPublication';
import { publishClaimsPillar } from '../../../lib/rateability/claimsPublication';
import { publishTransparencyPillar } from '../../../lib/rateability/transparencyPublication';
import { selectScoreHighlights } from '../../../lib/scoreHighlights';
import { getPrivateByteStore } from '../../../packetContribution/sourceAssets';
import { PACKET_SESSION_STORAGE_KEY } from '../../../packetContribution/sessionStore';
import { PACKET_SESSION_SCHEMA, type PacketContributionSession } from '../../../packetContribution/types';
import type { BodyPillarResult } from '../../../lib/truscoreEngine/pillars/bodyPillar';
import { sha256Hex } from '../../../packetContribution/sha256';
import { PostgresAuthorityStore } from '../../../../backend/vercel/lib/evidenceAuthorityPg';
import type { Product } from '../../../types/product';
import { calculateTrustScore } from '../../../utils/trustScore';

const BARCODE = '9300673555555';
const bytes = new TextEncoder().encode('packet-source');
const hash = sha256Hex(bytes);
const memory = new Map<string, string>();

function service(env: 'uat' | 'production' = 'uat', extra: ConstructorParameters<typeof EvidenceAuthority>[1] = {}) {
  return new EvidenceAuthority(new MemoryAuthorityStore(), {
    authorityEnv: env,
    founderAdminToken: 'founder-uat',
    ...extra,
  });
}

function packet(wording: string): EvidenceFactInput {
  return { domain: 'packet_claims', exactWording: wording, claimValue: wording };
}

async function send(
  authority: EvidenceAuthority,
  contributorId: string,
  facts: EvidenceFactInput[],
  idempotencyKey: string,
  extra: Partial<{ declaredSha256: string; sourceBytes: Uint8Array }> = {}
) {
  return authority.submit(contributorId, {
    idempotencyKey,
    barcode: BARCODE,
    sourceBytes: extra.sourceBytes ?? bytes,
    declaredSha256: extra.declaredSha256 ?? hash,
    facts,
    clientAuthority: {
      admissionStatus: 'admitted',
      productionEpoch: 'forged-epoch',
      recordClass: 'production',
      scoringEligible: true,
      canonicalPromoted: true,
      receiverEligibility: { claims_packet: { eligible: true } },
    },
  });
}

beforeEach(() => {
  memory.clear();
  delete process.env.EXPO_PUBLIC_BACKEND_URL;
  delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => memory.get(key) ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
    memory.set(key, value);
  });
});

describe('Wave 4A shared evidence authority', () => {
  it('keeps the migration identical to the Postgres schema and locks subject rows', () => {
    const file = fs.readFileSync(
      path.join(process.cwd(), 'db/migrations/20260928_wave4a_evidence_authority.sql'),
      'utf8'
    );
    expect(file.trim()).toBe(EVIDENCE_AUTHORITY_SCHEMA_SQL.trim());
    expect(file).toContain('evidence_version_content_immutable');
    expect(file).toContain('UNIQUE (subject_id, version_no)');
    expect(file).toContain('idempotency_key TEXT PRIMARY KEY');
    const pg = fs.readFileSync(
      path.join(process.cwd(), 'backend/vercel/lib/evidenceAuthorityPg.ts'),
      'utf8'
    );
    expect(pg).toContain('FOR UPDATE');
    expect(pg).not.toContain('EVIDENCE_AUTHORITY_SCHEMA_SQL');
    expect(pg).toContain('assertSchemaReady');
    expect(pg).toContain('SET governance_state = $2');
    expect(pg).not.toContain('jsonb_set');
    const script = fs.readFileSync(
      path.join(process.cwd(), 'backend/vercel/scripts/apply-evidence-authority-schema.cjs'),
      'utf8'
    );
    expect(script).toContain('20260928_wave4a_evidence_authority.sql');
    const api = fs.readFileSync(path.join(process.cwd(), 'backend/vercel/api/evidence-authority.ts'), 'utf8');
    expect(api).toContain('evidence_authority_schema_unavailable');
    expect(api).not.toContain('CREATE TABLE');
    expect(SCHEMA_IDENTITY_GAPS.length).toBeGreaterThan(0);
    expect(() => assertEvidenceAuthoritySchemaReady(null)).toThrow('evidence_authority_schema_unavailable');
    expect(() => assertEvidenceAuthoritySchemaReady('public.evidence_versions')).not.toThrow();
  });

  it('fails a runtime evidence request when the authority schema is absent', async () => {
    const queries: string[] = [];
    const store = new PostgresAuthorityStore({
      query: async (sql: string) => {
        queries.push(sql);
        return { rows: [{ relation: null }] };
      },
      connect: async () => {
        throw new Error('schema check must fail before a connection is used to write');
      },
    });
    await expect(store.transaction(async () => undefined)).rejects.toThrow('evidence_authority_schema_unavailable');
    expect(queries.join('\n')).not.toContain('CREATE TABLE');
  });

  it('allocates distinct versions for concurrent same-subject submissions', async () => {
    const authority = service();
    const contributor = await authority.issueCredential();
    const [first, second] = await Promise.all([
      send(authority, contributor.contributorId, [{ domain: 'ingredients_nutrition', ingredientsText: 'oats' }], 'c1'),
      send(authority, contributor.contributorId, [{ domain: 'ingredients_nutrition', ingredientsText: 'wheat' }], 'c2'),
    ]);
    const rows = await authority.history(BARCODE);
    expect(rows.map((row) => row.versionNo).sort()).toEqual([1, 2]);
    expect(new Set(rows.map((row) => row.versionId)).size).toBe(2);
    expect(first.admissionSeqs[0]).not.toBe(second.admissionSeqs[0]);
    const snapshot = await authority.snapshot(BARCODE);
    expect(snapshot.prevailing).toHaveLength(1);
    expect(snapshot.prevailing[0].admissionSeq).toBe(Math.max(first.admissionSeqs[0], second.admissionSeqs[0]));
  });

  it('returns the existing outcome for an idempotent retry', async () => {
    const authority = service();
    const contributor = await authority.issueCredential();
    const first = await send(authority, contributor.contributorId, [packet('High protein')], 'same');
    const retry = await send(authority, contributor.contributorId, [packet('High protein changed')], 'same');
    expect(retry.versionIds).toEqual(first.versionIds);
    expect(await authority.history(BARCODE)).toHaveLength(1);
    expect((await authority.snapshot(BARCODE)).prevailing[0].evidence.exactWording).toBe('High protein');
  });

  it('lets the latest admitted version prevail and keeps earlier content immutable', async () => {
    const authority = service();
    const store = new MemoryAuthorityStore();
    const locked = new EvidenceAuthority(store, { authorityEnv: 'uat', founderAdminToken: 'founder-uat' });
    const contributor = await locked.issueCredential();
    await send(locked, contributor.contributorId, [packet('High protein')], 'v1');
    await send(locked, contributor.contributorId, [packet('Source of protein')], 'v2');
    const rows = await locked.history(BARCODE);
    expect(rows[0].content.exactWording).toBe('High protein');
    expect(rows[1].content.exactWording).toBe('Source of protein');
    expect((await locked.snapshot(BARCODE)).prevailing[0].evidence.exactWording).toBe('Source of protein');
    expect((await locked.events(rows[0].versionId)).some((event) => event.kind === 'admitted')).toBe(true);
    expect(() => store.dangerouslyRewriteContent()).toThrow('evidence_version_content_immutable');
  });

  it('does not reinstate the previous admitted version after founder withdrawal', async () => {
    const authority = service();
    const contributor = await authority.issueCredential();
    const first = await send(authority, contributor.contributorId, [packet('High protein')], 'old');
    const second = await send(authority, contributor.contributorId, [packet('Source of protein')], 'new');
    expect(await authority.govern('founder-uat', second.versionIds[0], 'withdraw')).toEqual({ ok: true });
    const snapshot = await authority.snapshot(BARCODE);
    expect(snapshot.prevailing).toHaveLength(0);
    const reloaded = await authority.snapshot(BARCODE);
    expect(reloaded.prevailing).toHaveLength(0);
    const history = await authority.history(BARCODE);
    expect(history.find((row) => row.versionId === first.versionIds[0])?.content.exactWording).toBe('High protein');
    expect(history.find((row) => row.versionId === second.versionIds[0])?.governance).toBe('withdrawn');
    expect(history.find((row) => row.versionId === second.versionIds[0])?.content.exactWording).toBe('Source of protein');
    const again = await send(authority, contributor.contributorId, [packet('High fibre')], 'reinstated');
    const current = await authority.snapshot(BARCODE);
    expect(current.prevailing).toHaveLength(1);
    expect(current.prevailing[0].evidence.exactWording).toBe('High fibre');
    expect(current.prevailing[0].versionId).not.toBe(first.versionIds[0]);
  });

  it('ignores forged client authority fields and admits without a confirmation', async () => {
    const uat = service('uat');
    const uatContributor = await uat.issueCredential();
    const uatOutcome = await send(uat, uatContributor.contributorId, [packet('High protein')], 'forged-uat');
    const uatRow = uatOutcome.snapshot?.prevailing[0];
    expect(uatRow?.evidence.productionEpoch).toBe('wave4a.uat');
    expect(uatRow?.evidence.canonicalPromoted).toBe(false);
    expect(uatRow?.evidence.admission?.admittedBy).toBe('wave4a-evidence-authority');
    expect(uatOutcome.snapshot?.prevailing[0].evidence.productionEpoch).toBe('wave4a.uat');
    expect(uatOutcome.snapshot?.prevailing[0].evidence.recordClass).toBeUndefined();
    const uatProjected = projectSnapshotForAssessment(uatOutcome.snapshot, 'uat');
    expect(uatOutcome.snapshot?.prevailing[0].evidence.productionEpoch).toBe('wave4a.uat');
    expect(selectPrevailingPacketClaims(uatProjected).map((row) => row.exactWording)).toContain('High protein');
    expect(projectSnapshotForAssessment(uatOutcome.snapshot, 'production')).toHaveLength(0);
    expect(projectSnapshotForAssessment(uatOutcome.snapshot, null)).toHaveLength(0);

    const production = service('production');
    const contributor = await production.issueCredential();
    const outcome = await send(production, contributor.contributorId, [packet('High protein')], 'forged-production');
    const projected = projectSnapshotForAssessment(outcome.snapshot, 'production');
    expect(projectSnapshotForAssessment(outcome.snapshot, 'uat')).toHaveLength(0);
    expect(projected[0].productionEpoch).toBe('wave4a.0');
    expect(projected[0].recordClass).toBe('production');
    expect(projected[0].canonicalPromoted).toBe(false);
    expect(projected[0].confirmations).toHaveLength(0);
    expect(isAssessmentEligibleForReceiver(projected[0], 'claims_packet')).toBe(true);
  });

  it('rejects self-confirmation and marks review_required after two disputes without withdrawing', async () => {
    const authority = service('production');
    const author = await authority.issueCredential();
    const other = await authority.issueCredential();
    const third = await authority.issueCredential();
    const outcome = await send(authority, author.contributorId, [packet('High protein')], 'governed');
    const versionId = outcome.versionIds[0];
    expect(await authority.confirm(author.contributorId, versionId)).toMatchObject({
      ok: false,
      reason: 'submitter_cannot_confirm',
    });
    expect(await authority.govern('not-the-founder', versionId, 'suppress')).toEqual({
      ok: false,
      reason: 'admin_unconfigured_or_rejected',
    });
    expect(await authority.dispute(other.contributorId, versionId)).toMatchObject({ ok: true, governance: 'active' });
    expect(await authority.dispute(third.contributorId, versionId)).toMatchObject({
      ok: true,
      governance: 'review_required',
    });
    expect(await authority.dispute(third.contributorId, versionId)).toMatchObject({
      ok: false,
      reason: 'active_response_exists',
    });
    const snapshot = await authority.snapshot(BARCODE);
    expect(snapshot.prevailing[0].governance).toBe('review_required');
    expect(snapshot.prevailing[0].evidence.state).not.toBe('withdrawn');
    const projected = projectSnapshotForAssessment(snapshot, 'production');
    expect(isAssessmentEligibleForReceiver(projected[0], 'claims_packet')).toBe(true);
  });

  it('gives both devices the same prevailing snapshot', async () => {
    let now = 1_700_000_000_000;
    const authority = service('production', { now: () => now });
    const deviceA = await authority.issueCredential();
    const deviceB = await authority.issueCredential();
    await send(authority, deviceA.contributorId, [packet('High protein')], 'positive-first');
    now += 60_000;
    await send(authority, deviceA.contributorId, [{ domain: 'packet_claims', packetAbsence: true, variantKey: undefined }], 'absence-later');
    const left = await authority.snapshot(BARCODE);
    const right = await authority.snapshot(BARCODE);
    expect(right.prevailing.map((row) => row.versionId)).toEqual(left.prevailing.map((row) => row.versionId));
    expect((await authority.history(BARCODE)).length).toBeGreaterThan(1);
    const projected = projectSnapshotForAssessment(left, 'production');
    expect(selectPrevailingPacketClaims(projected)).toHaveLength(0);
    expect(selectAdmittedPacketAbsence(projected)).toBe(true);
    expect(deviceB.contributorId).not.toBe(deviceA.contributorId);
    await authority.linkAccount(deviceA.contributorId, 'future-account');
    expect((await authority.history(BARCODE))[0].contributorId).toBe(deviceA.contributorId);
  });

  it('does not let UAT evidence into a production authority or projection', async () => {
    const uat = service('uat');
    const production = service('production');
    const contributor = await uat.issueCredential();
    const outcome = await send(uat, contributor.contributorId, [packet('High protein')], 'uat-only');
    expect((await production.snapshot(BARCODE)).prevailing).toHaveLength(0);
    expect(outcome.snapshot?.prevailing[0].evidence.productionEpoch).toBe('wave4a.uat');
    expect(projectSnapshotForAssessment(outcome.snapshot, 'production')).toHaveLength(0);
    expect(selectPrevailingPacketClaims(projectSnapshotForAssessment(outcome.snapshot, 'uat')).map((row) => row.exactWording)).toContain(
      'High protein'
    );
    expect(outcome.snapshot?.epoch).toBe('wave4a.uat');
    expect(outcome.snapshot?.recordClass).toBe('uat');
    expect(hash).toBe(createHash('sha256').update(bytes).digest('hex'));
  });

  it('scores from the cache when the snapshot is unavailable and never from local pending evidence', async () => {
    const authority = service();
    const contributor = await authority.issueCredential();
    const outcome = await send(authority, contributor.contributorId, [packet('High protein')], 'cache');
    const missed = await loadAuthoritativeAssessment(BARCODE, {
      fetchSnapshot: async () => {
        throw new Error('offline');
      },
    });
    expect(missed).toMatchObject({ source: 'none', evidence: [] });
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    await rememberSnapshot(outcome.snapshot!);
    const cached = await loadAuthoritativeAssessment(BARCODE, {
      fetchSnapshot: async () => {
        throw new Error('offline');
      },
    });
    expect(cached.source).toBe('cache');
    expect(cached.evidence).toHaveLength(outcome.snapshot?.prevailing.length);
    await upsertLocalEvidence(
      createPendingEvidence({
        evidenceId: `${BARCODE}|packet_claims|local|v1`,
        barcode: BARCODE,
        domain: 'packet_claims',
        evidenceVersion: 1,
        claimKey: 'local pending',
        claimValue: 'Not admitted locally',
        exactWording: 'Not admitted locally',
        submitterId: 'local',
        createdAt: 1,
        admissionStatus: 'admitted',
        productionEpoch: 'wave4a.0',
        recordClass: 'production',
      })
    );
    memory.clear();
    const product = stampCoreTruthAuthority({
      barcode: BARCODE,
      product_name: 'Oats',
      source: 'openfoodfacts',
      nutriments: {},
    } as Product);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('offline'));
    const scored = await calculateTrustScore(product);
    expect(scored.rveelGovernedPacketClaims).toBeUndefined();
  });

  it('creates OFF dispatch from admitted nutrition and does not call a live OFF host', async () => {
    const transport = jest.fn(async () => ({ ok: true, status: 200 }));
    const idle = service();
    const contributor = await idle.issueCredential();
    const idleOutcome = await send(
      idle,
      contributor.contributorId,
      [{ domain: 'ingredients_nutrition', ingredientsText: 'oats, water' }],
      'off-idle'
    );
    expect(idleOutcome.snapshot?.offDispatch[0]).toMatchObject({
      status: 'pending_unconfigured',
      target: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      readBackStatus: 'not_run',
    });
    expect(idleOutcome.snapshot?.offDispatch[0].fields.ingredients_text).toBe('oats, water');
    expect(idleOutcome.snapshot?.offDispatch[0].lineage).toEqual([
      expect.objectContaining({ offField: 'ingredients_text', basis: 'ingredients_text' }),
    ]);
    expect(transport).not.toHaveBeenCalled();

    const blocked = service('uat', {
      offTarget: 'https://world.openfoodfacts.net/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
    const blockedWriter = await blocked.issueCredential();
    const blockedOutcome = await send(blocked, blockedWriter.contributorId, [{ domain: 'ingredients_nutrition', ingredientsText: 'wheat' }], 'off-live-blocked');
    expect(blockedOutcome.snapshot?.offDispatch[0].target).toBeNull();
    expect(transport).not.toHaveBeenCalled();

    const productionOff = service('production', {
      offTarget: 'https://world.openfoodfacts.net/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
    const productionWriter = await productionOff.issueCredential();
    const productionOutcome = await send(productionOff, productionWriter.contributorId, [{ domain: 'ingredients_nutrition', ingredientsText: 'barley' }], 'off-production-disabled');
    expect(productionOutcome.snapshot?.offDispatch[0].target).toBeNull();
    expect(productionOutcome.snapshot?.offDispatch[0].status).toBe('pending_unconfigured');
    expect(transport).not.toHaveBeenCalled();

    const live = service('uat', {
      offTarget: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
    const writer = await live.issueCredential();
    const sent = await send(live, writer.contributorId, [{ domain: 'ingredients_nutrition', ingredientsText: 'rye' }], 'off-send');
    expect(liveOffNetworkWriteAllowed()).toBe(false);
    expect(sent.snapshot?.offDispatch[0].status).toBe('pending');
    expect(transport).not.toHaveBeenCalled();
    await live.dispatchPendingOff(BARCODE);
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        target: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
        fields: expect.objectContaining({ ingredients_text: 'rye' }),
      })
    );
    expect(String(transport.mock.calls[0][0].target)).not.toContain('world.openfoodfacts.net');
    const dispatched = await live.snapshot(BARCODE);
    expect(dispatched.offDispatch[0].status).toBe('sent');
    expect(dispatched.prevailing.map((row) => row.versionId)).toEqual(
      sent.snapshot?.prevailing.map((row) => row.versionId)
    );
  });

  it('arms pending_unconfigured OFF rows when live execute later becomes available', async () => {
    const transport = jest.fn(async () => ({ ok: true, status: 200, note: 'fields saved' }));
    const store = new MemoryAuthorityStore();
    const idle = new EvidenceAuthority(store, {
      authorityEnv: 'uat',
      founderAdminToken: 'founder-uat',
      offTarget: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: false,
      offTransport: transport,
    });
    const contributor = await idle.issueCredential();
    const queued = await send(
      idle,
      contributor.contributorId,
      [{ domain: 'ingredients_nutrition', ingredientsText: 'oats, water' }],
      'off-later-arm'
    );
    expect(queued.snapshot?.offDispatch[0].status).toBe('pending_unconfigured');
    expect(await idle.dispatchPendingOff(BARCODE)).toEqual({ sent: 0, failed: 0 });
    expect(transport).not.toHaveBeenCalled();

    const later = new EvidenceAuthority(store, {
      authorityEnv: 'uat',
      founderAdminToken: 'founder-uat',
      offTarget: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
    await later.dispatchPendingOff(BARCODE);
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({ ingredients_text: 'oats, water' }),
      })
    );
    expect(
      (await later.snapshot(BARCODE)).offDispatch.find(
        (row) => row.fields.ingredients_text === 'oats, water'
      )?.status
    ).toBe('sent');
  });

  it('caps Confidence at Limited when a published pillar uses primary contribution evidence', async () => {
    const authority = service('production');
    const contributor = await authority.issueCredential();
    const outcome = await send(
      authority,
      contributor.contributorId,
      [packet('High protein'), { domain: 'packet_claims', packetAbsence: true }],
      'confidence'
    );
    const projected = projectSnapshotForAssessment(outcome.snapshot, 'production');
    const ethics = calculateEthicsPillar(
      { barcode: BARCODE, product_name: 'Oats', labels_tags: [], nutriments: {} } as Product,
      { admittedPacketAbsence: selectAdmittedPacketAbsence(projected) }
    );
    const claims = publishClaimsPillar({
      product: { barcode: BARCODE, product_name: 'Oats' } as Product,
      ethics: {
        ...ethics,
        details: {
          ...ethics.details,
          claimsAssessment: {
            ...ethics.details.claimsAssessment!,
            benchmark_checks: [
              { source: 'ktc', status: 'no_finding' },
              { source: 'bbfaw', status: 'no_finding' },
            ],
          },
        },
      },
      authoritative: { claimsPacket: true, claimsBenchmark: true },
    });
    expect(claims.confidence).toBe('limited');
    expect(claims.s26?.code).toBe('CLAIMS_LIMITED_PRIMARY_CONTRIBUTION');

    const body = publishBodyPillar({
      product: {
        barcode: BARCODE,
        nutriscore_grade: 'b',
        nova_group: 1,
        _rveelPrimaryContributionBodyDependence: true,
      } as Product,
      body: {
        score: 15,
        adjustments: [],
        details: { hasNutriScore: true, nutriscoreGrade: 'b', wholeProduceAdjustmentApplied: false },
      } as unknown as BodyPillarResult,
      authoritative: { bodyNutrition: true, bodyProcessing: true },
    });
    expect(body.confidence).toBe('limited');
    expect(body.s26?.code).toBe('BODY_LIMITED_PRIMARY_CONTRIBUTION');

    const origin = await send(
      authority,
      contributor.contributorId,
      [
        {
          domain: 'origins',
          exactWording: 'Honey from New Zealand',
          claimValue: 'New Zealand',
          originStructured: {
            claimType: 'ingredient_origin',
            primaryCountry: 'New Zealand',
            ingredientSubject: 'Honey',
          },
        },
      ],
      'origin-confidence'
    );
    const originFacts = selectPrevailingOriginFacts(projectSnapshotForAssessment(origin.snapshot, 'production'));
    const honey = {
      barcode: BARCODE,
      product_name: 'Honey',
      source: 'openfoodfacts',
      ingredients_text: 'honey',
      ingredients_text_en: 'honey',
      ingredients_lc: 'en',
      lang: 'en',
      additives_tags: [],
      rveelGovernedOrigins: originFacts,
    } as Product;
    const transparency = publishTransparencyPillar({
      product: honey,
      open: calculateOpenPillar(honey),
      authoritative: { transparencyIngredient: true, transparencyOrigins: true },
    });
    expect(transparency.confidence).toBe('limited');
    expect(transparency.s26?.code).toBe('TRANSPARENCY_LIMITED_PRIMARY_CONTRIBUTION');
  });

  it('uses the frozen origin subject for each claim type and versions a later country', async () => {
    const authority = service('production');
    const contributor = await authority.issueCredential();
    const origin = (
      claimType: 'made_in' | 'packed_in' | 'grown_in' | 'produced_in' | 'ingredient_origin',
      country: string,
      ingredientSubject?: string
    ): EvidenceFactInput => ({
      domain: 'origins',
      claimValue: country,
      exactWording: `${claimType} ${country}`,
      originStructured: { claimType, primaryCountry: country, ingredientSubject },
    });
    await send(
      authority,
      contributor.contributorId,
      [
        origin('made_in', 'New Zealand'),
        origin('packed_in', 'Australia'),
        origin('grown_in', 'Fiji', 'sugar'),
        origin('produced_in', 'Italy', 'tomatoes'),
        origin('ingredient_origin', 'Ghana', 'cocoa'),
        origin('ingredient_origin', 'New Zealand', 'honey'),
      ],
      'origin-subjects'
    );
    expect((await authority.snapshot(BARCODE)).prevailing.map((row) => row.subjectKey).sort()).toEqual([
      'origins|grown_in',
      'origins|ingredient_origin:cocoa',
      'origins|ingredient_origin:honey',
      'origins|made_in',
      'origins|packed_in',
      'origins|produced_in',
    ]);
    await send(authority, contributor.contributorId, [origin('made_in', 'Australia')], 'made-in-australia');
    const madeIn = (await authority.history(BARCODE)).filter((row) => row.subjectKey === 'origins|made_in');
    expect(madeIn.map((row) => row.versionNo).sort()).toEqual([1, 2]);
    expect(madeIn.find((row) => row.versionNo === 1)?.content.claimValue).toBe('New Zealand');
    expect(
      (await authority.snapshot(BARCODE)).prevailing.find((row) => row.subjectKey === 'origins|made_in')?.evidence
        .claimValue
    ).toBe('Australia');
    await send(authority, contributor.contributorId, [origin('grown_in', 'Brazil', 'coffee')], 'grown-coffee');
    const grown = (await authority.history(BARCODE)).filter((row) => row.subjectKey === 'origins|grown_in');
    expect(grown.map((row) => row.versionNo).sort()).toEqual([1, 2]);
    expect(
      (await authority.snapshot(BARCODE)).prevailing.filter((row) => row.subjectKey === 'origins|grown_in')
    ).toHaveLength(1);
    expect(
      (await authority.snapshot(BARCODE)).prevailing
        .map((row) => row.subjectKey)
        .filter((key) => key.startsWith('origins|ingredient_origin:'))
        .sort()
    ).toEqual(['origins|ingredient_origin:cocoa', 'origins|ingredient_origin:honey']);
  });

  it('rejects a mismatched source hash before admission', async () => {
    const authority = service();
    const contributor = await authority.issueCredential();
    const outcome = await send(authority, contributor.contributorId, [packet('High protein')], 'bad-hash', {
      declaredSha256: 'deadbeef',
    });
    expect(outcome.status).toBe('source_hash_mismatch');
    expect(await authority.history(BARCODE)).toHaveLength(0);
  });

  it('restores whole-packet absence precedence in both directions and publishes assessed-neutral 15/25', async () => {
    let now = 1_800_000_000_000;
    const authority = service('production', { now: () => now });
    const contributor = await authority.issueCredential();
    await send(authority, contributor.contributorId, [packet('High protein')], 'pos-1');
    now += 60_000;
    const absence = await send(
      authority,
      contributor.contributorId,
      [{ domain: 'packet_claims', packetAbsence: true }],
      'absence-1'
    );
    const afterAbsence = projectSnapshotForAssessment(absence.snapshot, 'production');
    expect(selectPrevailingPacketClaims(afterAbsence)).toHaveLength(0);
    expect(selectAdmittedPacketAbsence(afterAbsence)).toBe(true);
    expect(absence.snapshot?.prevailing.map((row) => row.evidence.variantKey ?? '')).not.toContain(
      'packet_claims|absence|scope:whole_packet'
    );
    const ethics = calculateEthicsPillar(
      { barcode: BARCODE, product_name: 'Oats', labels_tags: [], nutriments: {} } as Product,
      { admittedPacketAbsence: true }
    );
    expect(ethics.details.claimsAssessment?.assessment_state).toBe('assessed_neutral');
    expect(ethics.score).toBe(15);
    expect(ethics.details.claimsAssessment?.fired_adjustments).toHaveLength(0);
    expect(
      ethics.adjustments.some((row) => row.highlightEligible && row.value === 0 && row.id.startsWith('claims.'))
    ).toBe(false);
    const highlights = selectScoreHighlights(
      ethics.adjustments.map((row) => ({
        pillar: 'Ethics' as const,
        id: row.id,
        value: row.value,
        highlightEligible: row.highlightEligible,
      }))
    );
    expect(highlights.byPillar.Ethics).toHaveLength(0);
    const published = publishClaimsPillar({
      product: { barcode: BARCODE, product_name: 'Oats' } as Product,
      ethics,
    });
    expect(published.publishedScore).toBe(15);
    now += 60_000;
    const restored = await send(authority, contributor.contributorId, [packet('Source of fibre')], 'pos-2');
    const afterPositive = projectSnapshotForAssessment(restored.snapshot, 'production');
    expect(selectAdmittedPacketAbsence(afterPositive)).toBe(false);
    expect(selectPrevailingPacketClaims(afterPositive).map((row) => row.exactWording)).toEqual(['Source of fibre']);
    expect((await authority.history(BARCODE)).filter((row) => row.domain === 'packet_claims').length).toBe(3);
  });

  it('keeps a non-scoring certification admitted', async () => {
    const authority = service('production');
    const contributor = await authority.issueCredential();
    const outcome = await send(
      authority,
      contributor.contributorId,
      [{ domain: 'certifications', claimValue: 'Made with care', labelsTags: ['en:made-with-care'], unitId: 'unit-lane-b' }],
      'lane-b'
    );
    expect(outcome.status).toBe('admitted');
    expect(outcome.admissionSeqs.length).toBeGreaterThan(0);
    expect(outcome.admittedUnitIds).toEqual(['unit-lane-b']);
    const row = outcome.snapshot?.prevailing.find((item) => item.evidence.domain === 'certifications');
    expect(row?.evidence.admissionStatus).toBe('admitted');
    expect(isAssessmentEligibleForReceiver(row!.evidence, 'ethics_certifications')).toBe(false);
  });

  it('registers one private image asset for a repeated prepared hash and stores no image bytes', async () => {
    const authority = service('uat');
    const contributor = await authority.issueCredential();
    const original = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2]);
    const declared = sha256Hex(original);
    expect(await authority.putAssetChunk({
      uploadId: 'upload-original',
      chunkIndex: 0,
      chunkCount: 1,
      totalBytes: original.length,
      declaredSha256: declared,
      bytes: original,
    })).toEqual({ ok: false, reason: 'chunk_transport_retired' });
    const missing = await send(
      authority,
      contributor.contributorId,
      [{ ...packet('High protein'), finalizedAssetId: 'asset-missing' }],
      'missing-asset',
      { sourceBytes: new Uint8Array() }
    );
    expect(missing.status).toBe('source_not_finalized');
    const image = {
      contributorId: contributor.contributorId,
      barcode: BARCODE,
      sha256: declared,
      byteLength: original.length,
      width: 32,
      height: 16,
      profileId: 'evidence-image-v1',
      profileVersion: 1,
      lineageSha256: sha256Hex(new Uint8Array([1, 1, 1, 1])),
      lineageByteLength: 400,
      lineageWidth: 4000,
      lineageHeight: 3000,
      blobPathname: `evidence-images/${contributor.contributorId}/${BARCODE}/${declared}.jpg`,
    };
    const finalized = await authority.registerPrivateEvidenceImage(image);
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    const repeated = await authority.registerPrivateEvidenceImage(image);
    expect(repeated).toMatchObject({ ok: true, assetId: finalized.assetId, sha256: declared, duplicate: true });
    const region = { x: 1, y: 2, width: 3, height: 4 };
    const admitted = await send(
      authority,
      contributor.contributorId,
      [
        {
          ...packet('High protein'),
          finalizedAssetId: finalized.assetId,
          derivedAssetId: 'derived-panel',
          region,
          unitId: 'unit-region',
        },
        {
          domain: 'packet_claims',
          exactWording: 'No added sugar',
          claimValue: 'No added sugar',
          finalizedAssetId: finalized.assetId,
          unitId: 'unit-whole',
        },
      ],
      'provenance',
      { sourceBytes: new Uint8Array() }
    );
    expect(admitted.status).toBe('admitted');
    const rows = await authority.history(BARCODE);
    expect(rows.every((row) => row.sourceAssetId === finalized.assetId)).toBe(true);
    expect(rows.find((row) => row.content.exactWording === 'High protein')?.content.sourceProvenance).toContain(
      'derived:derived-panel'
    );
    expect(rows.find((row) => row.content.exactWording === 'High protein')?.content.sourceProvenance).toContain(
      'region:1,2,3,4'
    );
    expect(rows.find((row) => row.content.exactWording === 'High protein')?.regionId).toBeTruthy();
  });

  it('dispatches each nutrition basis separately and never falls through to the live OFF host', async () => {
    const transport = jest.fn(async () => ({ ok: true, status: 200 }));
    const authority = service('uat', {
      offTarget: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
    const contributor = await authority.issueCredential();
    const outcome = await send(
      authority,
      contributor.contributorId,
      [
        {
          domain: 'ingredients_nutrition',
          nutritionBasis: 'per_100g',
          nutriments: [{ attribute: 'sugars', value: 4, unit: 'g' }],
        },
        {
          domain: 'ingredients_nutrition',
          nutritionBasis: 'per_serving',
          nutriments: [{ attribute: 'sugars', value: 9, unit: 'g' }],
        },
      ],
      'two-bases'
    );
    const dispatches = outcome.snapshot?.offDispatch || [];
    expect(dispatches).toHaveLength(2);
    const per100 = dispatches.find((row) => row.fields.nutrition_data_per === '100g');
    const perServing = dispatches.find((row) => row.fields.nutrition_data_per === 'serving');
    expect(per100?.fields.nutriment_sugars).toBe('4');
    expect(per100?.fields.nutriment_sugars_unit).toBe('g');
    expect(per100?.fields.nutriment_sugars_100g).toBeUndefined();
    expect(per100?.fields.nutriment_sugars_serving).toBeUndefined();
    expect(perServing?.fields.nutriment_sugars_serving).toBe('9');
    expect(perServing?.fields.nutriment_sugars).toBeUndefined();
    expect(per100?.lineage).toEqual([
      expect.objectContaining({ offField: 'nutriment_sugars', basis: 'per_100g' }),
    ]);
    expect(perServing?.lineage).toEqual([
      expect.objectContaining({ offField: 'nutriment_sugars_serving', basis: 'per_serving' }),
    ]);
    expect(transport).not.toHaveBeenCalled();
    await authority.dispatchPendingOff(BARCODE);
    expect(transport.mock.calls.map((call) => call[0].target)).toEqual([
      'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
      'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
    ]);
    expect(JSON.stringify(transport.mock.calls)).not.toContain('world.openfoodfacts.net');
    expect(liveOffNetworkWriteAllowed()).toBe(false);
  });

  it('drops a snapshot older than the cache bound and aborts a slow authority', async () => {
    const authority = service('uat');
    const contributor = await authority.issueCredential();
    const outcome = await send(authority, contributor.contributorId, [packet('High protein')], 'cache-age');
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    await rememberSnapshot(outcome.snapshot!, 10);
    const stale = await loadAuthoritativeAssessment(BARCODE, {
      fetchSnapshot: async () => {
        throw new Error('offline');
      },
      now: () => 10 + SNAPSHOT_CACHE_MAX_AGE_MS + 1,
    });
    expect(stale).toMatchObject({ source: 'none', evidence: [] });
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://authority.example';
    let aborted = false;
    (global.fetch as jest.Mock).mockImplementation(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        })
    );
    const slow = await loadAuthoritativeAssessment(BARCODE, { timeoutMs: 20 });
    expect(aborted).toBe(true);
    expect(slow.source).toBe('none');
  });

  it('retries an unsent unit batch without treating an earlier acknowledgement as the later unit', async () => {
    const sourceA = new TextEncoder().encode('photo-a');
    const sourceB = new TextEncoder().encode('photo-b');
    await getPrivateByteStore().put('packet/a', sourceA);
    await getPrivateByteStore().put('packet/b', sourceB);
    const unit = (
      unitId: string,
      statement: string,
      assetId: string,
      coverage: PacketContributionSession['units'][number]['support']
    ): PacketContributionSession['units'][number] => ({
      unitId,
      sessionId: 'session-1',
      domain: 'packet_claims',
      statement,
      support: coverage,
      origin: 'manual',
      extractionRunId: null,
      observationId: null,
      disposition: null,
      status: 'reviewed',
    });
    const session: PacketContributionSession = {
      schema: PACKET_SESSION_SCHEMA,
      sessionId: 'session-1',
      barcode: BARCODE,
      createdAt: 1,
      updatedAt: 1,
      status: 'open',
      sourceAssets: [
        {
          assetId: 'local-a',
          sessionId: 'session-1',
          contentSha256: sha256Hex(sourceA),
          byteLength: sourceA.length,
          privateKey: 'packet/a',
          source: 'camera',
          framing: 'unspecified',
          locationMetadata: 'absent',
          capturedAt: 1,
          imagePhase: 'available',
          remoteAssetId: 'server-a',
        },
        {
          assetId: 'local-b',
          sessionId: 'session-1',
          contentSha256: sha256Hex(sourceB),
          byteLength: sourceB.length,
          privateKey: 'packet/b',
          source: 'camera',
          framing: 'unspecified',
          locationMetadata: 'absent',
          capturedAt: 2,
          imagePhase: 'available',
          remoteAssetId: 'server-b',
        },
      ],
      derivedAssets: [
        {
          derivedAssetId: 'crop-b',
          sourceAssetId: 'local-b',
          transform: { kind: 'region', x: 4, y: 5, width: 6, height: 7 },
          createdAt: 2,
        },
      ],
      extractionRuns: [],
      units: [
        unit('unit-a', 'High protein', 'local-a', { coverage: 'whole_image', sourceAssetId: 'local-a' }),
        unit('unit-b', 'Source of fibre', 'local-b', {
          coverage: 'region',
          sourceAssetId: 'local-b',
          derivedAssetId: 'crop-b',
        }),
      ],
    };
    const facts = evidenceFactsForUnits(
      session,
      session.units,
      new Map([
        ['local-a', 'server-a'],
        ['local-b', 'server-b'],
      ])
    );
    expect(facts.map((fact) => fact.finalizedAssetId)).toEqual(['server-a', 'server-b']);
    expect(facts[1].region).toEqual({ x: 4, y: 5, width: 6, height: 7 });
    expect(facts[1].derivedAssetId).toBe('crop-b');
    expect(facts[0].finalizedAssetId).not.toBe(facts[1].finalizedAssetId);
    memory.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([{ ...session, units: [session.units[0]] }]));
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    const keys: string[] = [];
    let failSubmit = true;
    (global.fetch as jest.Mock).mockImplementation(async (_url: string, init?: { body?: string }) => {
      if (!init?.body) return { ok: true, json: async () => ({ authorityEnv: 'uat' }) };
      const body = JSON.parse(init.body) as {
        action?: string;
        idempotencyKey?: string;
        uploadId?: string;
        facts?: Array<{ unitId?: string; finalizedAssetId?: string }>;
      };
      if (body.action === 'issue-credential') {
        return { ok: true, json: async () => ({ token: 'credential-token' }) };
      }
      if (body.action === 'upload-asset-chunk' || body.action === 'finalize-asset') {
        return { ok: true, json: async () => ({ ok: true, assetId: `server-${body.uploadId}` }) };
      }
      if (body.action === 'submit') {
        keys.push(body.idempotencyKey || '');
        if (failSubmit) return { ok: false, status: 503, json: async () => ({}) };
        const admittedUnitIds = (body.facts || []).map((fact) => fact.unitId).filter((id): id is string => !!id);
        return {
          ok: true,
          json: async () => ({
            outcome: {
              status: 'admitted',
              admittedUnitIds,
              snapshot: {
                barcode: BARCODE,
                authorityEnv: 'uat',
                epoch: 'wave4a.uat',
                recordClass: 'uat',
                generatedAt: 1,
                prevailing: [],
                offDispatch: [],
              },
            },
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    const first = await transmitSessionToAuthority('session-1');
    expect(first.admitted).toBe(false);
    expect(first.pendingOutbox).toBe(true);
    // The 5xx submit is replayed once in the same send, with the same key, before it is parked.
    expect(keys).toEqual([keys[0], keys[0]]);
    failSubmit = false;
    await retryUnsentEvidenceSubmissions();
    expect(keys).toHaveLength(3);
    expect(keys[2]).toBe(keys[0]);
    memory.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([session]));
    const corrected = { ...session.units[0], statement: 'High protein corrected' };
    expect(unitRevision(corrected)).not.toBe(unitRevision(session.units[0]));
    const withCorrection: PacketContributionSession = {
      ...session,
      units: [corrected, session.units[1]],
    };
    memory.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([withCorrection]));
    const later = await transmitSessionToAuthority('session-1');
    expect(later.admitted).toBe(true);
    expect(later.admittedUnitIds).toEqual(['unit-a', 'unit-b']);
    expect(keys).toHaveLength(4);
    expect(keys[3]).not.toBe(keys[0]);
    const again = await transmitSessionToAuthority('session-1');
    expect(again.admitted).toBe(false);
    expect(keys).toHaveLength(4);
  });

  it('lets only the uploading contributor cite a finalized asset for its product', async () => {
    const authority = service('uat');
    const owner = await authority.issueCredential();
    const other = await authority.issueCredential();
    const declared = sha256Hex(new Uint8Array([1, 2, 3, 4]));
    const finalized = await authority.registerPrivateEvidenceImage({
      contributorId: owner.contributorId,
      barcode: BARCODE,
      sha256: declared,
      byteLength: 4,
      width: 8,
      height: 8,
      profileId: 'evidence-image-v1',
      profileVersion: 1,
      lineageSha256: sha256Hex(new Uint8Array([9, 9, 9, 9])),
      lineageByteLength: 9,
      lineageWidth: 4000,
      lineageHeight: 3000,
      blobPathname: `evidence-images/${owner.contributorId}/${BARCODE}/${declared}.jpg`,
    });
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    const stolen = await send(
      authority,
      other.contributorId,
      [{ ...packet('High protein'), finalizedAssetId: finalized.assetId }],
      'stolen-asset',
      { sourceBytes: new Uint8Array() }
    );
    expect(stolen.status).toBe('source_not_owned');
    expect(await authority.history(BARCODE)).toHaveLength(0);
    const otherProduct = await authority.submit(owner.contributorId, {
      idempotencyKey: 'other-product',
      barcode: '00001111',
      facts: [{ ...packet('High protein'), finalizedAssetId: finalized.assetId }],
    });
    expect(otherProduct.status).toBe('source_not_owned');
    const owned = await send(
      authority,
      owner.contributorId,
      [{ ...packet('High protein'), finalizedAssetId: finalized.assetId }],
      'owned-asset',
      { sourceBytes: new Uint8Array() }
    );
    expect(owned.status).toBe('admitted');
    expect((await authority.history(BARCODE)).every((row) => row.sourceAssetId === finalized.assetId)).toBe(true);
  });

  it('accepts only the live OFF write hostname and stays off by default', async () => {
    const transport = jest.fn(async () => ({ ok: true, status: 200 }));
    const rejected = [
      'https://world.openfoodfacts.net/cgi/product_jqm2.pl',
      'https://world.openfoodfacts.net.evil.example/cgi/product_jqm2.pl',
      'https://preview.world.openfoodfacts.org/cgi/product_jqm2.pl',
      'https://evil.example/world.openfoodfacts.org',
      'http://world.openfoodfacts.org/cgi/product_jqm2.pl',
      'not a url',
    ];
    for (const offTarget of rejected) {
      const authority = service('uat', {
        offTarget,
        offCredentialsConfigured: true,
        offExecute: true,
        offTransport: transport,
      });
      const contributor = await authority.issueCredential();
      const outcome = await send(
        authority,
        contributor.contributorId,
        [{ domain: 'ingredients_nutrition', ingredientsText: 'oats' }],
        `off-${offTarget.length}`
      );
      expect(outcome.snapshot?.offDispatch[0].target).toBeNull();
      expect(outcome.snapshot?.offDispatch[0].status).toBe('pending_unconfigured');
    }
    expect(transport).not.toHaveBeenCalled();
    const idle = service('uat', { offTransport: transport });
    const idleContributor = await idle.issueCredential();
    const idleOutcome = await send(
      idle,
      idleContributor.contributorId,
      [{ domain: 'ingredients_nutrition', ingredientsText: 'rye' }],
      'off-default-host'
    );
    expect(idleOutcome.snapshot?.offDispatch[0]).toMatchObject({
      status: 'pending_unconfigured',
      target: 'https://world.openfoodfacts.org/cgi/product_jqm2.pl',
    });
    expect(transport).not.toHaveBeenCalled();
    expect(liveOffNetworkWriteAllowed()).toBe(false);
  });

  it('refuses the retired chunk transport and still rejects an unknown asset', async () => {
    const authority = service('uat');
    const contributor = await authority.issueCredential();
    expect(
      await authority.putAssetChunk({
        uploadId: 'too-big',
        chunkIndex: 0,
        chunkCount: 1,
        totalBytes: MAX_EVIDENCE_ORIGINAL_BYTES + 1,
        declaredSha256: 'aa',
        bytes: new Uint8Array([1]),
      })
    ).toEqual({ ok: false, reason: 'chunk_transport_retired' });
    const finalized = await authority.finalizeAssetUpload({
      uploadId: 'short-sum',
      declaredSha256: sha256Hex(new Uint8Array(8)),
      contributorId: contributor.contributorId,
      barcode: BARCODE,
    });
    expect(finalized).toEqual({ ok: false, reason: 'chunk_transport_retired' });
    const cited = await send(
      authority,
      contributor.contributorId,
      [{ ...packet('High protein'), finalizedAssetId: 'asset-never-finalized' }],
      'unreconstructed',
      { sourceBytes: new Uint8Array() }
    );
    expect(cited.status).toBe('source_not_finalized');
  });

  it('does not transmit when the server authority environment does not match the build', async () => {
    const session: PacketContributionSession = {
      schema: PACKET_SESSION_SCHEMA,
      sessionId: 'guard-session',
      barcode: BARCODE,
      createdAt: 1,
      updatedAt: 1,
      status: 'open',
      sourceAssets: [],
      derivedAssets: [],
      extractionRuns: [],
      units: [
        {
          unitId: 'guard-unit',
          sessionId: 'guard-session',
          domain: 'packet_claims',
          statement: 'High protein',
          support: { coverage: 'whole_image', sourceAssetId: 'local-a' },
          origin: 'manual',
          extractionRunId: null,
          observationId: null,
          disposition: null,
          status: 'reviewed',
        },
      ],
    };
    memory.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([session]));
    const actions: string[] = [];
    (global.fetch as jest.Mock).mockImplementation(async (_url: string, init?: { method?: string; body?: string }) => {
      actions.push(init?.body ? (JSON.parse(init.body) as { action?: string }).action || 'post' : 'probe');
      if (!init?.body) return { ok: true, json: async () => ({ authorityEnv: 'production' }) };
      return { ok: true, json: async () => ({ token: 'should-not-issue', assetId: 'should-not-upload' }) };
    });
    delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    const unset = await transmitSessionToAuthority('guard-session');
    expect(unset).toMatchObject({ admitted: false, pendingOutbox: false, snapshot: null });
    expect(actions).toEqual([]);
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    const mismatched = await transmitSessionToAuthority('guard-session');
    expect(mismatched).toMatchObject({ admitted: false, pendingOutbox: false, snapshot: null });
    expect(actions).toEqual(['probe']);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('authority_unreachable'));
    const unreachable = await transmitSessionToAuthority('guard-session');
    expect(unreachable).toMatchObject({ admitted: false, pendingOutbox: false, snapshot: null });
    expect(actions).toEqual(['probe']);
  });
});
