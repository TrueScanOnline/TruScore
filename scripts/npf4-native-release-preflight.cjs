#!/usr/bin/env node
/**
 * NPF4 native release preflight — Instruction 029.
 * Validates effective founder profile configuration and live NPF4 backend
 * before any paid EAS build. Exit 0 = PASS, non-zero = FAIL (do not invoke EAS).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const BACKEND = 'https://truscoreapi-npf4-uat.vercel.app';
const BASELINE_TAG = 'rveel-mvp-founder-baseline-20261216';
const PROFILES = ['npf4-rc-founders-android', 'npf4-rc-founders-ios'];

const MANDATORY_ENV = {
  EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE: '1',
  EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION: '1',
  EXPO_PUBLIC_MVP_COMMUNITY_AGREEMENTS: '1',
  EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV: 'uat',
  EXPO_PUBLIC_BACKEND_URL: BACKEND,
  EXPO_PUBLIC_STORE_RELEASE: '0',
  EXPO_PUBLIC_NPF_PUBLIC_OFF_WRITES: '0',
  OFF_LIVE_WRITE_EXECUTE: '0',
  EXPO_PUBLIC_DYNAMIC_SIGNALS_ASSET: '1',
  EXPO_PUBLIC_FOOD_RECALL_CORRECTED_PATH: '1',
};

const failures = [];
const notes = [];

function fail(msg) {
  failures.push(msg);
  console.error('FAIL  ' + msg);
}
function pass(msg) {
  console.log('PASS  ' + msg);
}
function note(msg) {
  notes.push(msg);
  console.log('NOTE  ' + msg);
}

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function parseDotEnv(rel) {
  const out = {};
  if (!fs.existsSync(path.join(ROOT, rel))) return out;
  for (const line of readText(rel).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 0) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 30000 }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(body);
        } catch (_) {
          /* ignore */
        }
        resolve({ status: res.statusCode, body, json });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('timeout ' + url));
    });
  });
}

function assertProfileEnv(eas, profileName) {
  const profile = eas.build && eas.build[profileName];
  if (!profile) {
    fail(`eas.json missing profile ${profileName}`);
    return;
  }
  const env = profile.env || {};
  for (const [k, v] of Object.entries(MANDATORY_ENV)) {
    if (String(env[k]) !== v) {
      fail(`${profileName}: ${k} expected=${v} actual=${env[k] === undefined ? '<missing>' : env[k]}`);
    } else {
      pass(`${profileName}: ${k}=${v}`);
    }
  }
  if (profileName.endsWith('-android')) {
    if (String(env.RVEEL_ANDROID_VERSION_CODE) !== '42') {
      fail(`${profileName}: RVEEL_ANDROID_VERSION_CODE expected=42 actual=${env.RVEEL_ANDROID_VERSION_CODE}`);
    } else {
      pass(`${profileName}: RVEEL_ANDROID_VERSION_CODE=42`);
    }
  }
  if (profileName.endsWith('-ios')) {
    if (!env.RVEEL_IOS_BUILD_NUMBER) {
      fail(`${profileName}: RVEEL_IOS_BUILD_NUMBER missing`);
    } else {
      pass(`${profileName}: RVEEL_IOS_BUILD_NUMBER=${env.RVEEL_IOS_BUILD_NUMBER}`);
    }
  }
}

async function main() {
  console.log('=== NPF4 native release preflight (Instruction 029) ===');
  console.log(`backend=${BACKEND}`);
  console.log(`cwd=${ROOT}`);

  // 1) EAS profiles
  const eas = readJson('eas.json');
  for (const p of PROFILES) assertProfileEnv(eas, p);

  // 2) Metro / Expo Go development env
  const dev = parseDotEnv('.env.development');
  for (const [k, v] of Object.entries({
    EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE: '1',
    EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION: '1',
    EXPO_PUBLIC_MVP_COMMUNITY_AGREEMENTS: '1',
    EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV: 'uat',
    EXPO_PUBLIC_BACKEND_URL: BACKEND,
    EXPO_PUBLIC_STORE_RELEASE: '0',
  })) {
    if (String(dev[k]) !== v) {
      fail(`.env.development: ${k} expected=${v} actual=${dev[k] === undefined ? '<missing>' : dev[k]}`);
    } else {
      pass(`.env.development: ${k}=${v}`);
    }
  }

  // 3) app.config.js production-default OFF for NPF (fail closed when unset)
  const appCfg = readText('app.config.js');
  if (!/EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '0'/.test(appCfg)) {
    fail("app.config.js must default EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE to '0' when unset");
  } else {
    pass("app.config.js defaults NATIVE_PRODUCT_INTAKE OFF when unset");
  }

  // 4) Native Android versionCode sync
  const gradle = readText('android/app/build.gradle');
  const m = gradle.match(/versionCode\s+(\d+)/);
  if (!m || m[1] !== '42') {
    fail(`android/app/build.gradle versionCode expected=42 actual=${m ? m[1] : '<missing>'}`);
  } else {
    pass('android/app/build.gradle versionCode=42');
  }

  // 5) Gate source contracts
  const gate = readText('src/config/nativeProductIntakeGate.ts');
  if (!gate.includes("EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE === '1'")) {
    fail('nativeProductIntakeGate missing explicit =1 entitlement check');
  } else {
    pass('nativeProductIntakeGate requires EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1');
  }
  const recovery = readText('src/components/productRecovery/ProductRecoveryState.tsx');
  if (!recovery.includes('isNativeProductIntakeEnabled()')) {
    fail('ProductRecoveryState missing isNativeProductIntakeEnabled gate');
  } else {
    pass('ProductRecoveryState gates Add this product on isNativeProductIntakeEnabled');
  }

  // 6) Live backend probes (not mocked)
  try {
    const intake = await httpGetJson(`${BACKEND}/api/product-intake`);
    if (intake.status !== 200 || !intake.json || intake.json.enabled !== true) {
      fail(
        `GET /api/product-intake expected HTTP 200 enabled:true got status=${intake.status} body=${intake.body.slice(0, 200)}`
      );
    } else {
      pass('GET /api/product-intake → 200 enabled:true');
    }
  } catch (e) {
    fail(`GET /api/product-intake network error: ${e.message}`);
  }

  try {
    const healthish = await httpGetJson(`${BACKEND}/api/health`).catch(() => null);
    if (healthish && healthish.status === 200) {
      pass('GET /api/health → 200');
    } else {
      // health may not exist — probe a known EA/surface path lightly
      note('GET /api/health not required; skipped or non-200');
    }
  } catch (_) {
    note('GET /api/health unavailable (non-blocking)');
  }

  // Community agreements surface (schema restored on NPF4 in Instruction 027)
  try {
    const ca = await httpGetJson(
      `${BACKEND}/api/community-agreements?barcode=0000000000000&surface=packet_claims`
    );
    if (ca.status === 200 || ca.status === 400 || ca.status === 404) {
      // 400/404 for invalid/missing product is fine; 503 schema-missing is not
      if (ca.status === 503 || (ca.body && /relation .* does not exist/i.test(ca.body))) {
        fail(`community-agreements schema unavailable: status=${ca.status}`);
      } else {
        pass(`GET /api/community-agreements reachable (status=${ca.status})`);
      }
    } else if (ca.status === 503) {
      fail(`community-agreements HTTP 503 — schema or service down`);
    } else {
      note(`community-agreements status=${ca.status} body=${ca.body.slice(0, 120)}`);
    }
  } catch (e) {
    fail(`community-agreements network error: ${e.message}`);
  }

  // 7) Baseline tag must remain present and not moved by this preflight
  note(`Permanent baseline tag expected unchanged: ${BASELINE_TAG}`);
  note('Preflight does not move tags or invoke EAS.');

  console.log('');
  if (failures.length) {
    console.error(`PREFLIGHT FAIL — ${failures.length} issue(s). Do not invoke EAS.`);
    for (const f of failures) console.error(' - ' + f);
    process.exit(1);
  }
  console.log('PREFLIGHT PASS — founder profiles + NPF4 backend ready for Android APK.');
  process.exit(0);
}

main().catch((e) => {
  console.error('PREFLIGHT FAIL — unhandled', e);
  process.exit(1);
});
