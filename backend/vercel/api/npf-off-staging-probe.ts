/**
 * Founder/worker-gated OFF staging reachability + identity write probe.
 * Isolated NPF4 only. Never targets public World OFF.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  readBackNpfOffIdentity,
  writeNpfOffIdentity,
} from '../lib/npfOffIdentityTransport';

function authorized(req: VercelRequest): boolean {
  const secret = process.env.NPF_WORKER_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = String(req.headers.authorization || '');
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const cron = String(req.headers['x-rveel-cron'] || req.headers['x-vercel-cron'] || '');
  return bearer === secret || cron === secret;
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
  const barcode =
    typeof body.barcode === 'string' && /^\d{8,14}$/.test(body.barcode)
      ? body.barcode
      : `93000000${String(Date.now()).slice(-5)}`.padEnd(13, '0').slice(0, 13);

  const preflight = await readBackNpfOffIdentity({ barcode, destination: 'staging' });
  if (action === 'read') {
    return res.status(200).json({
      ok: !preflight.retrievalFailed,
      barcode,
      preflight,
      stagingWriteEnabled: process.env.NPF_OFF_STAGING_WRITE_ENABLED === '1',
      stagingUserConfigured: Boolean(process.env.NPF_OFF_STAGING_USER_ID?.trim()),
    });
  }

  if (action !== 'write_probe') {
    return res.status(400).json({ ok: false, reason: 'action_invalid' });
  }
  if (preflight.retrievalFailed) {
    return res.status(503).json({ ok: false, reason: 'staging_unreachable', preflight });
  }
  if (preflight.available) {
    return res.status(409).json({ ok: false, reason: 'barcode_already_present', preflight });
  }

  const jobId = `npfj_${'b'.repeat(24)}`;
  const written = await writeNpfOffIdentity({
    jobId,
    barcode,
    productName: 'NPF Staging Probe',
    brands: 'Rveel NPF',
    destination: 'staging',
  });
  await new Promise(r => setTimeout(r, 1500));
  const readback = await readBackNpfOffIdentity({ barcode, destination: 'staging' });
  return res.status(200).json({
    ok: written.ok === true && readback.available === true,
    barcode,
    written,
    readback,
  });
}
