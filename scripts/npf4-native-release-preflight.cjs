#!/usr/bin/env node
/**
 * NPF4 native release preflight — Instruction 029 pre-build lock.
 * Validates resolved founder profile configuration and live NPF4 backend.
 * Exit 0 = PASS. Non-zero = FAIL (do not invoke EAS).
 * Does NOT start builds or reserve build numbers.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const BACKEND = 'https://truscoreapi-npf4-uat.vercel.app';
const BASELINE_TAG = 'rveel-mvp-founder-baseline-20261216';
const PROFILES = ['npf4-rc-founders-android', 'npf4-rc-founders-ios'];
/** Known eligible NPF4 UAT product used by Instruction 027 live CA checks. */
const WAFER = '9414125000103';
const CA_GROUPS = ['nutrition', 'ingredients', 'origins', 'packet_information'];
const ABSENT_HEADING = 'Oops... this is a little embarrassing.';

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

function fail(msg) {
  failures.push(msg);
  console.error('FAIL  ' + msg);
}
function pass(msg) {
  console.log('PASS  ' + msg);
}
function note(msg) {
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

/** Resolve eas.json profile env with `extends` inheritance (child overrides parent). */
function resolveProfileEnv(eas, profileName, seen = new Set()) {
  if (!eas.build || !eas.build[profileName]) {
    throw new Error(`missing profile ${profileName}`);
  }
  if (seen.has(profileName)) throw new Error(`circular extends: ${profileName}`);
  seen.add(profileName);
  const profile = eas.build[profileName];
  let base = {};
  if (profile.extends) {
    base = resolveProfileEnv(eas, profile.extends, seen);
  }
  return { ...base, ...(profile.env || {}) };
}

async function main() {
  console.log('=== NPF4 native release preflight (pre-build lock) ===');
  console.log(`backend=${BACKEND}`);
  console.log(`cwd=${ROOT}`);
  console.log('NO EAS BUILD IS STARTED BY THIS SCRIPT.');

  const eas = readJson('eas.json');
  const resolved = {};

  for (const name of PROFILES) {
    let env;
    try {
      env = resolveProfileEnv(eas, name);
      resolved[name] = env;
    } catch (e) {
      fail(`${name}: resolve failed — ${e.message}`);
      continue;
    }
    for (const [k, v] of Object.entries(MANDATORY_ENV)) {
      if (String(env[k]) !== v) {
        fail(`${name} resolved: ${k} expected=${v} actual=${env[k] === undefined ? '<missing>' : env[k]}`);
      } else {
        pass(`${name} resolved: ${k}=${v}`);
      }
    }
    if (name.endsWith('-android')) {
      if (!env.RVEEL_ANDROID_VERSION_CODE) {
        fail(`${name}: RVEEL_ANDROID_VERSION_CODE missing`);
      } else {
        pass(`${name}: RVEEL_ANDROID_VERSION_CODE=${env.RVEEL_ANDROID_VERSION_CODE} (configured; not reserved)`);
      }
    }
    if (name.endsWith('-ios')) {
      if (!env.RVEEL_IOS_BUILD_NUMBER) {
        fail(`${name}: RVEEL_IOS_BUILD_NUMBER missing`);
      } else {
        pass(`${name}: RVEEL_IOS_BUILD_NUMBER=${env.RVEEL_IOS_BUILD_NUMBER} (configured; not reserved)`);
      }
    }
  }

  // Equivalent approved feature entitlements across platforms (except platform version keys)
  if (resolved[PROFILES[0]] && resolved[PROFILES[1]]) {
    for (const k of Object.keys(MANDATORY_ENV)) {
      if (String(resolved[PROFILES[0]][k]) !== String(resolved[PROFILES[1]][k])) {
        fail(`cross-platform mismatch ${k}: android=${resolved[PROFILES[0]][k]} ios=${resolved[PROFILES[1]][k]}`);
      }
    }
    pass('Android and iOS founder profiles share equivalent approved feature entitlements');
  }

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

  const appCfg = readText('app.config.js');
  if (!/EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '0'/.test(appCfg)) {
    fail("app.config.js must default EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE to '0' when unset");
  } else {
    pass("app.config.js defaults NATIVE_PRODUCT_INTAKE OFF when unset");
  }

  // Platform-native Android versionCode must match profile env when both set
  const gradle = readText('android/app/build.gradle');
  const gm = gradle.match(/versionCode\s+(\d+)/);
  const androidVc = resolved['npf4-rc-founders-android'] && resolved['npf4-rc-founders-android'].RVEEL_ANDROID_VERSION_CODE;
  if (!gm) {
    fail('android/app/build.gradle versionCode missing');
  } else if (androidVc && String(gm[1]) !== String(androidVc)) {
    fail(`android versionCode mismatch gradle=${gm[1]} eas=${androidVc}`);
  } else {
    pass(`android/app/build.gradle versionCode=${gm[1]} synced with profile`);
  }

  const copy = readText('src/components/productRecovery/productRecoveryCopy.ts');
  if (!copy.includes(`ABSENT_HERO_TITLE = '${ABSENT_HEADING}'`)) {
    fail(`ABSENT_HERO_TITLE must be exactly "${ABSENT_HEADING}"`);
  } else {
    pass(`NPF absent heading exact: ${ABSENT_HEADING}`);
  }
  if (!copy.includes("CONTRIBUTION_ADD_PRODUCT_LABEL = 'Add this product'")) {
    fail('CONTRIBUTION_ADD_PRODUCT_LABEL must be Add this product');
  } else {
    pass('Add this product label present');
  }

  const gate = readText('src/config/nativeProductIntakeGate.ts');
  if (!gate.includes("EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE === '1'")) {
    fail('nativeProductIntakeGate missing explicit =1 entitlement check');
  } else {
    pass('nativeProductIntakeGate requires EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1');
  }
  const recovery = readText('src/components/productRecovery/ProductRecoveryState.tsx');
  if (!recovery.includes('isNativeProductIntakeEnabled()') || !recovery.includes('canOfferIntake')) {
    fail('ProductRecoveryState missing intake entitlement gate for Add this product');
  } else {
    pass('ProductRecoveryState gates Add this product on isNativeProductIntakeEnabled');
  }

  // Tutorial wiring (source)
  const layout = readText('app/_layout.tsx');
  if (!layout.includes('<TutorialHost />') || !layout.includes('tutorialNavigationRef')) {
    fail('TutorialHost not mounted at root');
  } else {
    pass('TutorialHost mounted at root with navigation ref');
  }
  const onboarding = readText('app/onboarding.tsx');
  if (!onboarding.includes('requestFirstRunTutorial()')) {
    fail('onboarding does not request first-run tutorial');
  } else {
    pass('onboarding requests first-run tutorial after acceptance');
  }

  // Live backend — product intake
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

  // Live Community Agreement — correct singular endpoint; 404 is FAIL
  for (const cardGroup of CA_GROUPS) {
    const url = `${BACKEND}/api/community-agreement?barcode=${encodeURIComponent(WAFER)}&cardGroup=${cardGroup}`;
    try {
      const ca = await httpGetJson(url);
      if (ca.status === 404) {
        fail(`GET /api/community-agreement ${cardGroup} → HTTP 404 (endpoint missing or wrong path)`);
        continue;
      }
      if (ca.status !== 200 || !ca.json) {
        fail(`GET /api/community-agreement ${cardGroup} → status=${ca.status} body=${ca.body.slice(0, 180)}`);
        continue;
      }
      const j = ca.json;
      if (j.authorityEnv !== 'uat') {
        fail(`community-agreement ${cardGroup}: authorityEnv expected=uat actual=${j.authorityEnv}`);
      }
      if (j.barcode !== WAFER) {
        fail(`community-agreement ${cardGroup}: barcode mismatch actual=${j.barcode}`);
      }
      if (j.cardGroup !== cardGroup) {
        fail(`community-agreement ${cardGroup}: cardGroup mismatch actual=${j.cardGroup}`);
      }
      if (j.eligible !== true) {
        fail(`community-agreement ${cardGroup}: expected eligible=true on known product`);
      }
      if (!j.revisionId || String(j.revisionId).length < 10) {
        fail(`community-agreement ${cardGroup}: missing authoritative revisionId`);
      }
      if (typeof j.count !== 'number' || j.count < 0) {
        fail(`community-agreement ${cardGroup}: invalid count`);
      }
      pass(
        `GET /api/community-agreement ${cardGroup} → 200 env=uat eligible=true count=${j.count} rev=${String(j.revisionId).slice(0, 12)}…`
      );
    } catch (e) {
      fail(`community-agreement ${cardGroup} network error: ${e.message}`);
    }
  }

  // Fail-closed for unknown/ineligible barcode
  try {
    const bad = await httpGetJson(
      `${BACKEND}/api/community-agreement?barcode=0000000000000&cardGroup=origins`
    );
    if (bad.status === 404 && bad.body && /Cannot GET|not found/i.test(bad.body) && !bad.json) {
      fail('community-agreement route missing (framework 404)');
    } else if (bad.status === 200 && bad.json && (bad.json.eligible === true || bad.json.fabricated === true)) {
      fail('community-agreement fabricated eligibility for unknown barcode');
    } else {
      pass(`community-agreement unknown barcode fail-closed-ish status=${bad.status}`);
    }
  } catch (e) {
    fail(`community-agreement ineligible probe error: ${e.message}`);
  }

  // Wrong plural path must NOT be treated as success
  try {
    const wrong = await httpGetJson(`${BACKEND}/api/community-agreements?barcode=${WAFER}`);
    if (wrong.status === 200) {
      note('plural /api/community-agreements unexpectedly 200 — singular path remains canonical');
    } else {
      pass(`plural /api/community-agreements not used (status=${wrong.status})`);
    }
  } catch (_) {
    note('plural community-agreements probe skipped');
  }

  note(`Permanent baseline tag must remain unchanged: ${BASELINE_TAG}`);
  note('Preflight does not start EAS Build/Submit or reserve build numbers.');

  console.log('');
  if (failures.length) {
    console.error(`PREFLIGHT FAIL — ${failures.length} issue(s). Do not invoke EAS.`);
    for (const f of failures) console.error(' - ' + f);
    process.exit(1);
  }
  console.log('PREFLIGHT PASS — configuration + live NPF4 backend verified (no build started).');
  process.exit(0);
}

main().catch((e) => {
  console.error('PREFLIGHT FAIL — unhandled', e);
  process.exit(1);
});
