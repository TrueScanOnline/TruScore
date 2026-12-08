/**
 * Local-only product-intake harness for client UX / draft device evidence.
 * NOT the UAT or production Vercel deployment. Do not claim live UAT receipt from this process.
 */
const http = require('http');
const { randomBytes, createHash } = require('crypto');

const PORT = Number(process.env.NPI_HARNESS_PORT || 8791);
const ENABLED = process.env.RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1';
const store = new Map(); // idempotencyKey -> record

function json(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key',
  });
  res.end(raw);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 200, { ok: true });
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname !== '/api/product-intake') {
    return json(res, 404, { ok: false, reason: 'not_found' });
  }

  if (!ENABLED) {
    if (req.method === 'GET' && !url.searchParams.get('receiptId')) {
      return json(res, 200, { ok: true, enabled: false });
    }
    return json(res, 503, { ok: false, reason: 'not_enabled', message: 'Harness intake disabled.' });
  }

  if (req.method === 'GET') {
    const receiptId = url.searchParams.get('receiptId');
    const token = url.searchParams.get('token');
    if (!receiptId) return json(res, 200, { ok: true, enabled: true });
    const hit = [...store.values()].find((r) => r.receiptId === receiptId && r.receiptToken === token);
    if (!hit) return json(res, 404, { ok: false, reason: 'not_found' });
    return json(res, 200, {
      ok: true,
      receiptId: hit.receiptId,
      barcode: hit.barcode,
      status: hit.status,
      productName: hit.productName,
      brand: hit.brand,
      hasFrontPhoto: hit.hasFrontPhoto,
      receivedAt: hit.receivedAt,
    });
  }

  if (req.method !== 'POST') return json(res, 405, { ok: false, reason: 'method' });

  try {
    const body = await readBody(req);
    const idem =
      (typeof body.idempotencyKey === 'string' && body.idempotencyKey) ||
      (typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : '');
    const barcode = typeof body.barcode === 'string' ? body.barcode : '';
    if (!/^\d{8,14}$/.test(barcode) || !idem) {
      return json(res, 400, { ok: false, reason: 'validation', message: 'Invalid barcode or key.' });
    }
    const productName = typeof body.productName === 'string' ? body.productName.trim() : '';
    const photos = Array.isArray(body.photos) ? body.photos : [];
    const hasFront = photos.some((p) => p && p.kind === 'front_of_pack' && p.base64);
    if (!productName && !hasFront) {
      return json(res, 400, {
        ok: false,
        reason: 'validation',
        message: 'Add a product name or a front-of-pack photo.',
      });
    }
    if (store.has(idem)) {
      const existing = store.get(idem);
      return json(res, 200, {
        ok: true,
        receiptId: existing.receiptId,
        receiptToken: existing.receiptToken,
        barcode: existing.barcode,
        status: existing.status,
        receivedAt: existing.receivedAt,
        idempotentReplay: true,
      });
    }
    const receiptToken = randomBytes(18).toString('base64url');
    const receiptId = `pir_${randomBytes(8).toString('hex')}`;
    const record = {
      receiptId,
      receiptToken,
      receiptTokenHash: createHash('sha256').update(receiptToken).digest('hex'),
      barcode,
      productName: productName || null,
      brand: body.brandUnknown ? null : body.brand || null,
      status: 'received',
      hasFrontPhoto: hasFront,
      receivedAt: new Date().toISOString(),
    };
    store.set(idem, record);
    return json(res, 201, {
      ok: true,
      receiptId,
      receiptToken,
      barcode,
      status: 'received',
      receivedAt: record.receivedAt,
    });
  } catch (e) {
    return json(res, 500, { ok: false, reason: 'server', message: String(e && e.message) });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[npi-harness] listening on http://0.0.0.0:${PORT} enabled=${ENABLED}`);
});
