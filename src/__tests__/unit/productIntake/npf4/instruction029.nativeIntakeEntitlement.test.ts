/**
 * Instruction 029 — NPF4 founder profiles must entitle native product intake.
 */
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../../../../../');

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

describe('Instruction 029 NPF native intake entitlement', () => {
  it('eas.json npf4 founder profiles set EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1', () => {
    const eas = JSON.parse(read('eas.json'));
    for (const name of ['npf4-rc-founders-android', 'npf4-rc-founders-ios']) {
      const env = eas.build[name]?.env ?? {};
      expect(env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE).toBe('1');
      expect(env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION).toBe('1');
      expect(env.EXPO_PUBLIC_MVP_COMMUNITY_AGREEMENTS).toBe('1');
      expect(env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV).toBe('uat');
      expect(env.EXPO_PUBLIC_BACKEND_URL).toBe('https://truscoreapi-npf4-uat.vercel.app');
      expect(env.EXPO_PUBLIC_STORE_RELEASE).toBe('0');
      expect(env.EXPO_PUBLIC_NPF_PUBLIC_OFF_WRITES).toBe('0');
    }
    expect(eas.build['npf4-rc-founders-android'].env.RVEEL_ANDROID_VERSION_CODE).toBe('42');
  });

  it('.env.development entitles NPF intake for Metro / Expo Go', () => {
    const env = read('.env.development');
    expect(env).toMatch(/EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE\s*=\s*1/);
    expect(env).toMatch(/EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION\s*=\s*1/);
    expect(env).toMatch(/EXPO_PUBLIC_BACKEND_URL=https:\/\/truscoreapi-npf4-uat\.vercel\.app/);
  });

  it('ProductRecoveryState still requires isNativeProductIntakeEnabled for Add this product', () => {
    const ui = read('src/components/productRecovery/ProductRecoveryState.tsx');
    expect(ui).toContain('isNativeProductIntakeEnabled');
    expect(ui).toContain('canOfferIntake');
    expect(ui).toContain('CONTRIBUTION_ADD_PRODUCT_LABEL');
  });

  it('app.config.js remains fail-closed default OFF when unset', () => {
    const cfg = read('app.config.js');
    expect(cfg).toMatch(/EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '0'/);
  });
});
