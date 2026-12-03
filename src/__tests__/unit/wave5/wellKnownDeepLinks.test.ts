import * as fs from 'fs';
import * as path from 'path';
import handler, {
  ANDROID_SHA256_CERT_FINGERPRINTS,
  APPLE_TEAM_ID,
} from '../../../../backend/vercel/api/well-known-deep-links';

const DEBUG_KEYSTORE_SHA256 =
  'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

function call(kind: string): { status: number; body: unknown } {
  const out = { status: 0, body: undefined as unknown };
  const res = {
    setHeader: () => res,
    status(code: number) {
      out.status = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      return res;
    },
  };
  handler({ query: { kind } } as never, res as never);
  return out;
}

describe('production app association files', () => {
  it('lists only the verified EAS signing certificate, never the debug keystore', () => {
    const { status, body } = call('assetlinks');
    expect(status).toBe(200);
    const [statement] = body as Array<{ target: { package_name: string; sha256_cert_fingerprints: string[] } }>;
    expect(statement.target.package_name).toBe('com.truescan.foodscanner');
    expect(statement.target.sha256_cert_fingerprints).toEqual([...ANDROID_SHA256_CERT_FINGERPRINTS]);
    expect(statement.target.sha256_cert_fingerprints).not.toContain(DEBUG_KEYSTORE_SHA256);
    for (const fp of statement.target.sha256_cert_fingerprints) {
      expect(fp).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    }
  });

  it('keeps the static /.well-known/assetlinks.json (served ahead of the function) identical', () => {
    const staticFile = fs.readFileSync(
      path.join(__dirname, '../../../../backend/vercel/public/.well-known/assetlinks.json'),
      'utf8'
    );
    expect(JSON.parse(staticFile)).toEqual(call('assetlinks').body);
  });

  it('serves the real Apple Team ID rather than a placeholder', () => {
    const { status, body } = call('apple');
    expect(status).toBe(200);
    const details = (body as { applinks: { details: Array<{ appID: string; paths: string[] }> } }).applinks.details;
    expect(APPLE_TEAM_ID).toMatch(/^[A-Z0-9]{10}$/);
    expect(details).toEqual([
      { appID: `${APPLE_TEAM_ID}.com.truescan.foodscanner`, paths: ['/barcode/*', '/barcode/*/*'] },
    ]);
    expect(JSON.stringify(body)).not.toContain('TEAM_ID.');
  });
});
