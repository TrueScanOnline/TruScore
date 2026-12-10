/**
 * Worker-gated public World OFF read/write probe (Instruction 010).
 * Isolated NPF4 only. Barcode-scoped; never synthetic.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  isNpfPublicOffWriteArmed,
  readBackNpfOffPublicIdentity,
  writeNpfOffPublicIdentity,
} from '../lib/npfOffIdentityTransport';

function authorized(req: VercelRequest): boolean {
  const secret = process.env.NPF_WORKER_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = String(req.headers.authorization || '');
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  return bearer === secret;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  if (!authorized(req)) return res.status(401).json({ ok: false, reason: 'worker_not_authorized' });
  if (process.env.NPF4_ISOLATED_UAT !== '1' && process.env.NPF_ISOLATED_DEPLOYMENT !== '1') {
    return res.status(503).json({ ok: false, reason: 'npf4_isolated_required' });
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action : 'read';
  const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
  if (!/^\d{8,14}$/.test(barcode)) {
    return res.status(400).json({ ok: false, reason: 'barcode_required' });
  }

  const preflight = await readBackNpfOffPublicIdentity({ barcode });
  const credsConfigured = Boolean(
    (process.env.NPF_OFF_PUBLIC_USER_ID || process.env.OFF_LIVE_WRITE_USER_ID || '').trim() &&
      (process.env.NPF_OFF_PUBLIC_PASSWORD || process.env.OFF_LIVE_WRITE_PASSWORD || '').trim()
  );

  if (action === 'read') {
    return res.status(200).json({
      ok: !preflight.retrievalFailed,
      barcode,
      preflight,
      armed: isNpfPublicOffWriteArmed(process.env, barcode),
      credsConfigured,
    });
  }

  if (action !== 'write_probe') {
    return res.status(400).json({ ok: false, reason: 'action_invalid' });
  }
  if (!isNpfPublicOffWriteArmed(process.env, barcode)) {
    return res.status(403).json({ ok: false, reason: 'public_write_unarmed', preflight });
  }
  if (preflight.retrievalFailed) {
    return res.status(503).json({ ok: false, reason: 'public_off_unreachable', preflight });
  }
  if (preflight.available) {
    return res.status(409).json({ ok: false, reason: 'barcode_already_present', preflight });
  }

  const written = await writeNpfOffPublicIdentity({
    jobId: `npfj_${'c'.repeat(24)}`,
    barcode,
    productName: typeof body.productName === 'string' ? body.productName : 'NPF Public Probe',
    brands: typeof body.brands === 'string' ? body.brands : 'Rveel NPF',
    destination: 'public',
  });
  await new Promise(r => setTimeout(r, 2000));
  const readback = await readBackNpfOffPublicIdentity({ barcode });
  return res.status(200).json({
    ok: written.ok === true && readback.available === true,
    barcode,
    written,
    readback,
  });
}
