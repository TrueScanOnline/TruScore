/**
 * Segregated NPF evidence-image storage.
 *
 * This tranche deliberately uses Postgres BYTEA so an unconfigured Blob token
 * cannot turn accepted evidence into metadata-only rows. It never writes
 * Evidence Authority evidence_source_assets.
 */

import { randomBytes } from 'crypto';
import type { Pool, PoolClient } from 'pg';
import {
  PRODUCT_INTAKE_ALLOWED_MIME,
  PRODUCT_INTAKE_MAX_PHOTO_BYTES,
} from './productIntakeValidation';
import { sha256Hex } from './npfSubmissionContext';

type NpfQuery = Pick<Pool | PoolClient, 'query'>;

export type NpfEvidenceImage = {
  evidenceId: string;
  receiptId: string;
  kind: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  byteLength: number;
  sha256: string;
  bytes: Buffer;
  lifecycleStatus: 'pending' | 'stored' | 'orphaned';
  createdAt: Date;
};

export type NpfEvidenceImageInput = {
  kind: string;
  mimeType: string;
  bytes: Buffer;
  sha256?: string;
};

const MAX_TOTAL_EVIDENCE_BYTES = PRODUCT_INTAKE_MAX_PHOTO_BYTES * 6;

export const NPF_EVIDENCE_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_evidence_images (
  evidence_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_length INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  image_bytes BYTEA NOT NULL,
  lifecycle_status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (receipt_id, kind, sha256)
);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_evidence_receipt
  ON rveel_npf_evidence_images (receipt_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_evidence_pending
  ON rveel_npf_evidence_images (lifecycle_status, created_at);
`;

export async function ensureNpfEvidenceSchema(db: NpfQuery): Promise<void> {
  await db.query(NPF_EVIDENCE_DDL);
}

export function sniffImageMime(bytes: Buffer): NpfEvidenceImage['mimeType'] | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function verifyNpfEvidenceImage(input: NpfEvidenceImageInput): NpfEvidenceImageInput & {
  mimeType: NpfEvidenceImage['mimeType'];
  sha256: string;
} {
  if (!input.bytes.length || input.bytes.length > PRODUCT_INTAKE_MAX_PHOTO_BYTES) {
    throw new Error('npf_evidence_size_invalid');
  }
  if (!PRODUCT_INTAKE_ALLOWED_MIME.has(input.mimeType)) {
    throw new Error('npf_evidence_mime_unsupported');
  }
  const sniffed = sniffImageMime(input.bytes);
  if (!sniffed || sniffed !== input.mimeType) {
    throw new Error('npf_evidence_mime_mismatch');
  }
  const actualHash = sha256Hex(input.bytes);
  if (input.sha256 && input.sha256 !== actualHash) {
    throw new Error('npf_evidence_hash_mismatch');
  }
  return { ...input, mimeType: sniffed, sha256: actualHash };
}

export async function insertNpfEvidenceImages(
  db: NpfQuery,
  receiptId: string,
  inputs: NpfEvidenceImageInput[]
): Promise<NpfEvidenceImage[]> {
  if (!receiptId || !inputs.length || inputs.length > 6)
    throw new Error('npf_evidence_set_invalid');
  const verified = inputs.map(verifyNpfEvidenceImage);
  const totalBytes = verified.reduce((total, image) => total + image.bytes.length, 0);
  if (totalBytes > MAX_TOTAL_EVIDENCE_BYTES) throw new Error('npf_evidence_total_size_invalid');

  const stored: NpfEvidenceImage[] = [];
  for (const image of verified) {
    const evidenceId = `npfei_${randomBytes(12).toString('hex')}`;
    const { rows } = await db.query(
      `INSERT INTO rveel_npf_evidence_images (
        evidence_id, receipt_id, kind, mime_type, byte_length, sha256, image_bytes, lifecycle_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'stored')
       RETURNING evidence_id, receipt_id, kind, mime_type, byte_length, sha256,
                 image_bytes, lifecycle_status, created_at`,
      [
        evidenceId,
        receiptId,
        image.kind,
        image.mimeType,
        image.bytes.length,
        image.sha256,
        image.bytes,
      ]
    );
    stored.push(mapEvidenceRow(rows[0]));
  }
  return stored;
}

export async function getNpfEvidenceImages(
  db: NpfQuery,
  receiptId: string
): Promise<NpfEvidenceImage[]> {
  const { rows } = await db.query(
    `SELECT evidence_id, receipt_id, kind, mime_type, byte_length, sha256,
            image_bytes, lifecycle_status, created_at
       FROM rveel_npf_evidence_images
      WHERE receipt_id = $1 AND lifecycle_status = 'stored'
      ORDER BY created_at, evidence_id`,
    [receiptId]
  );
  return rows.map(mapEvidenceRow);
}

export async function markOrphanedPendingNpfEvidence(
  db: NpfQuery,
  olderThan: Date
): Promise<number> {
  const result = await db.query(
    `UPDATE rveel_npf_evidence_images AS image
        SET lifecycle_status = 'orphaned', updated_at = NOW()
      WHERE image.lifecycle_status = 'pending'
        AND image.created_at < $1
        AND NOT EXISTS (
          SELECT 1 FROM rveel_product_intake_candidates AS candidate
           WHERE candidate.receipt_id = image.receipt_id
        )`,
    [olderThan.toISOString()]
  );
  return result.rowCount ?? 0;
}

export async function deleteOrphanedNpfEvidence(db: NpfQuery, olderThan: Date): Promise<number> {
  const result = await db.query(
    `DELETE FROM rveel_npf_evidence_images
      WHERE lifecycle_status = 'orphaned' AND updated_at < $1`,
    [olderThan.toISOString()]
  );
  return result.rowCount ?? 0;
}

function mapEvidenceRow(row: any): NpfEvidenceImage {
  return {
    evidenceId: row.evidence_id,
    receiptId: row.receipt_id,
    kind: row.kind,
    mimeType: row.mime_type,
    byteLength: Number(row.byte_length),
    sha256: row.sha256,
    bytes: Buffer.isBuffer(row.image_bytes) ? row.image_bytes : Buffer.from(row.image_bytes),
    lifecycleStatus: row.lifecycle_status,
    createdAt: new Date(row.created_at),
  };
}
