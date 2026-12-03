/**
 * Single serverless function for iOS AASA + Android Digital Asset Links (Hobby plan function count).
 * Rewrites from /.well-known/* and /api/.well-known/* (see vercel.json).
 *
 * Identities are hardcoded, not read from env: Windows Vercel-CLI env CR/LF contamination broke DAL before.
 */

import { VercelRequest, VercelResponse } from '@vercel/node';

export const ANDROID_PACKAGE_NAME = 'com.truescan.foodscanner';

/**
 * EAS-managed Android keystore for com.truescan.foodscanner (signs every EAS internal and store build).
 * If Google Play App Signing re-signs store installs, its App signing key SHA-256 (Play Console >
 * App integrity) must be added here before Play-installed apps can verify.
 */
export const ANDROID_SHA256_CERT_FINGERPRINTS = [
  '49:B3:A0:FB:32:36:8D:76:79:BF:62:72:E0:3B:20:BC:2D:6F:A9:22:BD:FE:72:7B:7D:A9:BF:EA:46:2A:39:62',
] as const;

/** TeamIdentifier on the App Store provisioning profile that signs the TestFlight builds. */
export const APPLE_TEAM_ID = 'TUWF3MFYRF';
export const IOS_BUNDLE_IDENTIFIER = 'com.truescan.foodscanner';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const kind = typeof req.query.kind === 'string' ? req.query.kind : '';

  if (kind === 'apple') {
    res.setHeader('Content-Type', 'application/json');

    const aasa = {
      applinks: {
        apps: [],
        details: [
          {
            appID: `${APPLE_TEAM_ID}.${IOS_BUNDLE_IDENTIFIER}`,
            paths: ['/barcode/*', '/barcode/*/*'],
          },
        ],
      },
    };

    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).json(aasa);
  }

  if (kind === 'assetlinks') {
    res.setHeader('Content-Type', 'application/json');

    const assetlinks = [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: ANDROID_PACKAGE_NAME,
          sha256_cert_fingerprints: [...ANDROID_SHA256_CERT_FINGERPRINTS],
        },
      },
    ];

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(assetlinks);
  }

  return res.status(400).json({ error: 'Invalid or missing kind (apple | assetlinks)' });
}
