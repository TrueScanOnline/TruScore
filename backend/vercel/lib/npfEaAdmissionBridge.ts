/**
 * NPF → Evidence Authority capability boundary (P6 STOP).
 *
 * A future bridge must consume a pre-issued, short-lived authorization token
 * created while the contributor is authenticated and bound to contributor,
 * receipt, and barcode. This module can hash/record/verify that capability but
 * does not mint one, impersonate a contributor, or call Evidence Authority.
 */

import { createHash, timingSafeEqual } from 'crypto';

export const NPF_EA_ADMISSION_STOP = {
  blocked: true,
  code: 'NPF_P6_AUTHENTICATED_ISSUER_NOT_AVAILABLE',
  reason:
    'No approved authenticated issuer currently pre-issues a contributor-bound NPF submission authorization. EA admission remains isolated.',
} as const;

export type NpfEaSubmissionAuthorization = {
  tokenHash: string;
  bindingHash: string;
  contributorIdHash: string;
  receiptId: string;
  barcode: string;
  expiresAt: Date;
  consumedAt: Date | null;
};

export interface NpfEaSubmissionAuthorizationStore {
  save(record: NpfEaSubmissionAuthorization): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<NpfEaSubmissionAuthorization | null>;
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  return (
    /^[a-f0-9]{64}$/.test(left) &&
    /^[a-f0-9]{64}$/.test(right) &&
    timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'))
  );
}

export function npfEaAuthorizationBindingHash(input: {
  contributorId: string;
  receiptId: string;
  barcode: string;
}): string {
  return hash(
    [
      'npf-ea-auth-v0',
      input.contributorId.trim(),
      input.receiptId.trim(),
      input.barcode.trim(),
    ].join('\n')
  );
}

/**
 * Records a token supplied by an approved authenticated issuer. It never
 * creates or returns a token.
 */
export async function recordPreissuedNpfEaAuthorization(
  store: NpfEaSubmissionAuthorizationStore,
  input: {
    contributorAuthenticated: true;
    contributorId: string;
    receiptId: string;
    barcode: string;
    preissuedToken: string;
    expiresAt: Date;
    now?: Date;
  }
): Promise<NpfEaSubmissionAuthorization> {
  const now = input.now ?? new Date();
  if (
    input.contributorAuthenticated !== true ||
    !input.contributorId.trim() ||
    !/^pir_[a-f0-9]{24}$/.test(input.receiptId) ||
    !/^\d{8,14}$/.test(input.barcode) ||
    input.preissuedToken.length < 32 ||
    input.expiresAt.getTime() <= now.getTime() ||
    input.expiresAt.getTime() - now.getTime() > 15 * 60 * 1000
  ) {
    throw new Error('npf_ea_authorization_invalid');
  }
  const record: NpfEaSubmissionAuthorization = {
    tokenHash: hash(`npf-ea-token:${input.preissuedToken}`),
    bindingHash: npfEaAuthorizationBindingHash(input),
    contributorIdHash: hash(`npf-ea-contributor:${input.contributorId.trim()}`),
    receiptId: input.receiptId,
    barcode: input.barcode,
    expiresAt: input.expiresAt,
    consumedAt: null,
  };
  await store.save(record);
  return record;
}

export async function verifyPreissuedNpfEaAuthorization(
  store: NpfEaSubmissionAuthorizationStore,
  input: {
    contributorId: string;
    receiptId: string;
    barcode: string;
    token: string;
    now?: Date;
  }
): Promise<boolean> {
  const tokenHash = hash(`npf-ea-token:${input.token}`);
  const record = await store.findByTokenHash(tokenHash);
  if (
    !record ||
    record.consumedAt ||
    record.expiresAt.getTime() <= (input.now ?? new Date()).getTime()
  ) {
    return false;
  }
  return (
    safeEqualHex(record.tokenHash, tokenHash) &&
    safeEqualHex(record.bindingHash, npfEaAuthorizationBindingHash(input)) &&
    record.receiptId === input.receiptId &&
    record.barcode === input.barcode
  );
}

export async function attemptNpfEaAdmissionBridge(): Promise<typeof NPF_EA_ADMISSION_STOP> {
  // STOP: intentionally no import of authority.ts, evidenceAuthorityPg, or API handler.
  return NPF_EA_ADMISSION_STOP;
}
