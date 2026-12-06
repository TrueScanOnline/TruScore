import {
  SHARE_REPRESENTATION_SCHEMA_VERSION,
  buildShareRepresentationRecord,
  createShareId,
  formatCardCreatedOnLabel,
} from '../../../../features/sharing/shareRepresentationRecord';
import {
  SHARE2_EVENT_SCHEMA_VERSION,
  buildShare2Event,
} from '../../../../utils/shareFunnelTelemetry';
import { buildShareUrl } from '../../../../utils/shareUrl';

describe('SHARE 2.0 representation record', () => {
  it('builds a versioned as-shared record without claiming image retention by default', () => {
    const record = buildShareRepresentationRecord({
      barcode: '9415077042117',
      share_context: 'packetClaims',
      publication_status: 'rated',
      published_overall_score_if_authorised: 72,
      share_url: 'https://truscoreapi.vercel.app/barcode/9415077042117?ctx=packetClaims',
      payload_kind: 'link',
    });
    expect(record.record_schema_version).toBe(SHARE_REPRESENTATION_SCHEMA_VERSION);
    expect(record.image_bytes_retained).toBe(false);
    expect(record.generated_asset_sha256).toBeNull();
    expect(record.source_evidence_snapshot_reference).toBeNull();
    expect(record.prevailing_evidence_revision_ids).toBeNull();
    expect(record.governed_publication_reference).toBeNull();
    expect(record.application_commit_sha).toBeNull();
    expect(record.backend_deployment_reference).toBeNull();
    expect(record.image_retention_proof_limitation).toMatch(/not a tamper-evident legal archive/i);
    expect(record.share_id).toMatch(/^sh_/);
    expect(record.created_at_utc).toMatch(/Z$/);
  });

  it('formats Card created on (not assessment authority)', () => {
    const label = formatCardCreatedOnLabel(new Date('2026-12-07T00:00:00.000Z'), 'UTC');
    expect(label).toContain('Card created on');
    expect(label).not.toContain('assessment as at');
    expect(label).toContain('2026');
  });

  it('creates high-entropy share ids suitable for ref correlation', () => {
    const a = createShareId();
    const b = createShareId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(20);
    const url = buildShareUrl('9414732208565', { context: 'packetClaims', ref: a, source: 'copy' });
    expect(url).toContain(`ref=${encodeURIComponent(a)}`);
  });
});

describe('SHARE 2.0 funnel telemetry honesty', () => {
  it('labels handoff_returned as non-delivery proof', () => {
    const event = buildShare2Event({
      event: 'share_handoff_returned',
      share_id: 'sh_test',
      barcode: '9415077042117',
      outcome: 'shared',
      intent: 'link',
    });
    expect(event.event_version).toBe(SHARE2_EVENT_SCHEMA_VERSION);
    expect(event.measurement_limitation).toMatch(/≠ verified recipient delivery|not proof/i);
  });

  it('labels link_copied as sender clipboard only', () => {
    const event = buildShare2Event({
      event: 'share_link_copied',
      share_id: 'sh_test',
      barcode: '9415077042117',
      intent: 'copy',
    });
    expect(event.measurement_limitation).toMatch(/clipboard only/i);
  });

  it('uses unique dedupe keys so legitimate repeats are not collapsed', () => {
    const a = buildShare2Event({
      event: 'share_intent_selected',
      share_id: 'sh_same',
      intent: 'link',
    });
    const b = buildShare2Event({
      event: 'share_intent_selected',
      share_id: 'sh_same',
      intent: 'link',
    });
    expect(a.dedupe_key).not.toBe(b.dedupe_key);
  });
});
