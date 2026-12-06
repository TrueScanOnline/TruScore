import {
  SHARE_REPRESENTATION_SCHEMA_VERSION,
  buildShareRepresentationRecord,
  formatAssessmentAsAtLabel,
} from '../../../../features/sharing/shareRepresentationRecord';
import {
  SHARE2_EVENT_SCHEMA_VERSION,
  buildShare2Event,
} from '../../../../utils/shareFunnelTelemetry';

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
    expect(record.image_retention_proof_limitation).toMatch(/not archived/i);
    expect(record.share_id).toMatch(/^sh_/);
    expect(record.created_at_utc).toMatch(/Z$/);
  });

  it('formats a compact assessment-as-at label', () => {
    const label = formatAssessmentAsAtLabel(new Date('2026-12-07T00:00:00.000Z'), 'UTC');
    expect(label).toContain('Rveel assessment as at');
    expect(label).toContain('2026');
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
});
