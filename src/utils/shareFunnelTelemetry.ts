/**
 * SHARE 2.0 — honest funnel telemetry.
 *
 * Distinguishes observable stages. Opening a share sheet is NOT verified delivery.
 * Clipboard copy is NOT recipient delivery. Store click is NOT install.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from './logger';
import { getBackendUrl } from '../config/backendConfig';
import { createShareId } from '../features/sharing/shareRepresentationRecord';

export const SHARE2_EVENT_SCHEMA_VERSION = 'share2.events.v1';

const LOCAL_KEY = '@rveel_share2_funnel_events_v1';
const MAX_LOCAL = 500;

export type Share2EventName =
  | 'share_preview_opened'
  | 'share_intent_selected'
  | 'share_payload_prepared'
  | 'share_handoff_started'
  | 'share_handoff_returned'
  | 'share_link_copied'
  | 'share_web_landing_requested'
  | 'share_web_landing_viewed'
  | 'share_web_open_app_clicked'
  | 'share_web_store_clicked'
  | 'share_app_deep_link_received'
  | 'share_product_result_loaded'
  | 'share_product_result_failed'
  | 'share_first_open_attributed'
  | 'share_representation_recorded'
  | 'share_representation_superseded_or_corrected';

export type Share2PrivacyClass = 'operational' | 'analytics_aggregate' | 'restricted_admin';

export interface Share2FunnelEvent {
  event: Share2EventName;
  event_version: string;
  share_id: string;
  ts_utc: string;
  dedupe_key: string;
  privacy_class: Share2PrivacyClass;
  barcode?: string;
  share_context?: string;
  platform?: string;
  intent?: 'link' | 'image' | 'copy' | 'platform';
  outcome?: 'shared' | 'dismissed' | 'failed' | 'unknown';
  has_url?: boolean;
  has_image?: boolean;
  caption_bytes?: number;
  measurement_limitation: string;
  props?: Record<string, string | number | boolean | null>;
}

function limitationFor(event: Share2EventName): string {
  switch (event) {
    case 'share_preview_opened':
      return 'Modal open only — not a share.';
    case 'share_intent_selected':
      return 'Sender intent only.';
    case 'share_payload_prepared':
      return 'Local payload ready — not delivered.';
    case 'share_handoff_started':
      return 'OS/app API invoked — may cancel.';
    case 'share_handoff_returned':
      return 'OS returned; sharedAction ≠ verified recipient delivery.';
    case 'share_link_copied':
      return 'Sender clipboard only — recipient did not receive the link.';
    case 'share_web_landing_requested':
      return 'May include crawlers/bots.';
    case 'share_web_landing_viewed':
      return 'Human classification is heuristic.';
    case 'share_web_open_app_clicked':
      return 'Click ≠ app open.';
    case 'share_web_store_clicked':
      return 'Click ≠ install.';
    case 'share_app_deep_link_received':
      return 'URL received; Result load is separate.';
    case 'share_product_result_loaded':
      return 'Verified Result for barcode.';
    case 'share_product_result_failed':
      return 'Lookup failed.';
    case 'share_first_open_attributed':
      return 'Deferred deep link often unsupported — treat as low confidence until proven.';
    case 'share_representation_recorded':
      return 'As-shared metadata only; not proof of final third-party message.';
    case 'share_representation_superseded_or_corrected':
      return 'Correction/supersession of prior representation metadata.';
    default:
      return 'See SHARE2_EVENT_DICTIONARY.';
  }
}

export function newShareSessionId(): string {
  return createShareId();
}

export function buildShare2Event(input: {
  event: Share2EventName;
  share_id: string;
  barcode?: string;
  share_context?: string;
  platform?: string;
  intent?: Share2FunnelEvent['intent'];
  outcome?: Share2FunnelEvent['outcome'];
  has_url?: boolean;
  has_image?: boolean;
  caption_bytes?: number;
  props?: Share2FunnelEvent['props'];
  privacy_class?: Share2PrivacyClass;
}): Share2FunnelEvent {
  const ts = new Date().toISOString();
  // Per-event uniqueness: do not collapse legitimate repeats via a minute window.
  const event_uid = `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const dedupe_key = event_uid;
  return {
    event: input.event,
    event_version: SHARE2_EVENT_SCHEMA_VERSION,
    share_id: input.share_id,
    ts_utc: ts,
    dedupe_key,
    privacy_class: input.privacy_class || 'analytics_aggregate',
    barcode: input.barcode,
    share_context: input.share_context,
    platform: input.platform,
    intent: input.intent,
    outcome: input.outcome,
    has_url: input.has_url,
    has_image: input.has_image,
    caption_bytes: input.caption_bytes,
    measurement_limitation: limitationFor(input.event),
    props: input.props,
  };
}

async function appendLocal(event: Share2FunnelEvent): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_KEY);
    const list: Share2FunnelEvent[] = raw ? JSON.parse(raw) : [];
    if (list.some((e) => e.dedupe_key === event.dedupe_key)) return;
    list.push(event);
    while (list.length > MAX_LOCAL) list.shift();
    await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch (error) {
    logger.warn('[share2Telemetry] local append failed', error);
  }
}

async function postOptional(event: Share2FunnelEvent): Promise<void> {
  const base = getBackendUrl();
  if (!base?.trim() || base.includes('YOUR-VERCEL-URL')) return;
  try {
    const url = `${base.replace(/\/$/, '')}/api/share-event`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schema: SHARE2_EVENT_SCHEMA_VERSION,
        event: event.event,
        share_id: event.share_id,
        barcode: event.barcode,
        platform: event.platform,
        itemType: event.share_context,
        outcome: event.outcome,
        intent: event.intent,
        t: Date.now(),
        limitation: event.measurement_limitation,
      }),
    });
    if (!res.ok) {
      logger.warn('[share2Telemetry] Non-OK response', res.status);
    }
  } catch (error) {
    logger.warn('[share2Telemetry] backend post failed', error);
  }
}

/** Record an observable funnel stage. Never implies unobserved delivery. */
export async function recordShare2Event(
  input: Parameters<typeof buildShare2Event>[0]
): Promise<Share2FunnelEvent> {
  const event = buildShare2Event(input);
  await appendLocal(event);
  void postOptional(event);
  return event;
}

export async function listShare2Events(): Promise<Share2FunnelEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function clearShare2Events(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LOCAL_KEY);
  } catch (error) {
    logger.warn('[share2Telemetry] clear failed', error);
  }
}
