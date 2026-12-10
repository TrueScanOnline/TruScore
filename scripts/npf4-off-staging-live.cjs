/**
 * Live OFF staging identity read/write/read-back outside Jest (Jest mocks global.fetch).
 * No public World OFF writes.
 */
process.env.NPF_OFF_STAGING_ORIGIN =
  process.env.NPF_OFF_STAGING_ORIGIN || 'https://world.openfoodfacts.net';
process.env.NPF_OFF_STAGING_WRITE_ENABLED = '1';
process.env.NPF_OFF_STAGING_USER_ID = process.env.NPF_OFF_STAGING_USER_ID || 'off';
process.env.NPF_OFF_STAGING_PASSWORD = process.env.NPF_OFF_STAGING_PASSWORD || 'off';

const path = require('path');
const { spawnSync } = require('child_process');

// Compile/require via babel-register-free path: duplicate minimal read using native fetch.
async function readIdentity(barcode) {
  const origin = 'https://world.openfoodfacts.net';
  const url = `${origin}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,last_editor,last_modified_t`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Basic ${Buffer.from('off:off').toString('base64')}`,
      'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)',
    },
    redirect: 'follow',
  });
  const finalHost = new URL(response.url || url).hostname;
  if (!finalHost.endsWith('.openfoodfacts.net') && finalHost !== 'openfoodfacts.net') {
    return { retrievalFailed: true, available: false, reason: 'redirect_escaped' };
  }
  const body = await response.json().catch(() => null);
  if (response.status === 404 || body?.status === 0 || body?.status === '0') {
    return { retrievalFailed: false, available: false, productName: null, brands: null };
  }
  if (!response.ok || !body?.product) {
    return { retrievalFailed: true, available: false, status: response.status };
  }
  return {
    retrievalFailed: false,
    available: true,
    productName: body.product.product_name || null,
    brands: body.product.brands || null,
  };
}

async function writeIdentity(barcode, jobId) {
  const origin = 'https://world.openfoodfacts.net';
  const form = new URLSearchParams();
  form.set('code', barcode);
  form.set('user_id', process.env.NPF_OFF_STAGING_USER_ID);
  form.set('password', process.env.NPF_OFF_STAGING_PASSWORD);
  form.set('product_name', 'NPF Staging Fixture');
  form.set('brands', 'Rveel NPF');
  form.set('app_name', 'Rveel-NPF');
  form.set('app_version', '0.1');
  form.set('app_uuid', jobId);
  const response = await fetch(`${origin}/cgi/product_jqm2.pl`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from('off:off').toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)',
    },
    body: form.toString(),
    redirect: 'follow',
  });
  const text = await response.text().catch(() => '');
  return { ok: response.ok, status: response.status, note: text.slice(0, 300) };
}

async function main() {
  const gtin = `93000000${String(Date.now()).slice(-5)}`.padEnd(13, '0').slice(0, 13);
  const jobId = `npfj_${'a'.repeat(24)}`;
  const preflight = await readIdentity(gtin);
  console.log(JSON.stringify({ step: 'preflight', gtin, preflight }));
  if (preflight.retrievalFailed) {
    console.error('FAIL preflight_retrieval');
    process.exit(1);
  }
  if (!preflight.available) {
    const written = await writeIdentity(gtin, jobId);
    console.log(JSON.stringify({ step: 'write', written }));
    // Brief index delay on staging
    await new Promise(r => setTimeout(r, 2000));
    const readback = await readIdentity(gtin);
    console.log(JSON.stringify({ step: 'readback', readback }));
    if (written.ok && readback.available) {
      const nameOk = String(readback.productName || '').includes('NPF Staging Fixture');
      console.log(JSON.stringify({ step: 'result', ok: nameOk, classificationHint: nameOk ? 'A_or_B' : 'review' }));
      process.exit(nameOk ? 0 : 2);
    }
    if (written.ok === false && written.status === 403) {
      console.log(JSON.stringify({ step: 'result', ok: false, reason: 'staging_credentials_require_founder_registration' }));
      process.exit(3);
    }
    console.log(JSON.stringify({ step: 'result', ok: false, reason: 'write_or_readback_incomplete' }));
    process.exit(2);
  }
  console.log(JSON.stringify({ step: 'result', ok: true, reason: 'gtin_already_present_preflight_ok' }));
  process.exit(0);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
