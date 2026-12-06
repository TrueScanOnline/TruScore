import AsyncStorage from '@react-native-async-storage/async-storage';
import { recordShare2Event } from './shareFunnelTelemetry';

const KEY = '@truescan_share_inbound';

export interface InboundShareAttribution {
  barcode: string;
  ctx?: string;
  src?: string;
  ref?: string;
  t: number;
}

export async function storeInboundShareAttribution(data: {
  barcode: string;
  ctx?: string;
  src?: string;
  ref?: string;
  coldStart?: boolean;
}): Promise<void> {
  const payload: InboundShareAttribution = {
    barcode: data.barcode,
    ctx: data.ctx,
    src: data.src,
    ref: data.ref,
    t: Date.now(),
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(payload));
  // Correlate Open App / Universal Link → app using opaque `ref` as share_id when present.
  const share_id = data.ref && /^sh_[\w.-]{8,120}$/.test(data.ref) ? data.ref : `inbound_${payload.t}`;
  void recordShare2Event({
    event: 'share_app_deep_link_received',
    share_id,
    barcode: data.barcode,
    share_context: data.ctx,
    platform: data.src,
    props: {
      cold_start: data.coldStart === true,
      has_share_ref: Boolean(data.ref && data.ref.startsWith('sh_')),
    },
  });
}

export async function markInboundShareResultLoaded(barcode: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as InboundShareAttribution;
    if (!parsed?.barcode || parsed.barcode !== barcode) return;
    const share_id =
      parsed.ref && /^sh_[\w.-]{8,120}$/.test(parsed.ref) ? parsed.ref : `inbound_${parsed.t}`;
    void recordShare2Event({
      event: 'share_product_result_loaded',
      share_id,
      barcode,
      share_context: parsed.ctx,
      platform: parsed.src,
      props: { attributed: true },
    });
  } catch {
    // non-blocking
  }
}
