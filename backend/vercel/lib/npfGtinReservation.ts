/**
 * Transactional GTIN reservation with leases and fencing versions.
 */

import type { Pool, PoolClient } from 'pg';
import type { NpfGtinIdentity } from './npfGtinIdentity';
import { findAmbiguousVariantReservations } from './npfGtinIdentity';

type NpfDestination = 'staging' | 'blocked';

export type NpfGtinLease = {
  canonicalGtin: string;
  destination: NpfDestination;
  ownerId: string;
  fencingVersion: number;
  leaseExpiresAt: Date;
};

export const NPF_GTIN_RESERVATION_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_gtin_reservations (
  canonical_gtin TEXT NOT NULL,
  destination TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  fencing_version BIGINT NOT NULL DEFAULT 1,
  lease_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (canonical_gtin, destination)
);
CREATE TABLE IF NOT EXISTS rveel_npf_gtin_reservation_variants (
  destination TEXT NOT NULL,
  variant_gtin TEXT NOT NULL,
  canonical_gtin TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (destination, variant_gtin)
);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_gtin_variants_canonical
  ON rveel_npf_gtin_reservation_variants (destination, canonical_gtin);
`;

export async function ensureNpfGtinReservationSchema(db: Pick<Pool, 'query'>): Promise<void> {
  await db.query(NPF_GTIN_RESERVATION_DDL);
}

export type ReserveNpfGtinResult =
  | { ok: true; lease: NpfGtinLease }
  | { ok: false; reason: 'ambiguous_variant' | 'lease_held'; conflicts?: string[] };

export async function reserveNpfGtin(
  pool: Pool,
  input: {
    identity: NpfGtinIdentity;
    destination: NpfDestination;
    ownerId: string;
    leaseMs?: number;
    now?: Date;
  }
): Promise<ReserveNpfGtinResult> {
  const leaseMs = input.leaseMs ?? 5 * 60 * 1000;
  if (!input.ownerId.trim() || leaseMs < 1_000) throw new Error('npf_reservation_input_invalid');
  const now = input.now ?? new Date();
  const expires = new Date(now.getTime() + leaseMs);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const variants = await client.query(
      `SELECT variant_gtin, canonical_gtin
         FROM rveel_npf_gtin_reservation_variants
        WHERE destination = $1 AND variant_gtin = ANY($2::text[])
        FOR UPDATE`,
      [input.destination, input.identity.variants]
    );
    const ambiguous = findAmbiguousVariantReservations(
      input.identity,
      variants.rows.map(row => ({
        variant: row.variant_gtin,
        canonicalGtin: row.canonical_gtin,
      }))
    );
    if (ambiguous.length) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        reason: 'ambiguous_variant',
        conflicts: ambiguous.map(row => row.variant),
      };
    }

    const current = await client.query(
      `SELECT canonical_gtin, destination, owner_id, fencing_version, lease_expires_at
         FROM rveel_npf_gtin_reservations
        WHERE canonical_gtin = $1 AND destination = $2
        FOR UPDATE`,
      [input.identity.primaryReservationKey, input.destination]
    );
    const row = current.rows[0];
    if (
      row &&
      new Date(row.lease_expires_at).getTime() > now.getTime() &&
      row.owner_id !== input.ownerId
    ) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'lease_held' };
    }

    const reserved = await client.query(
      `INSERT INTO rveel_npf_gtin_reservations (
         canonical_gtin, destination, owner_id, fencing_version, lease_expires_at
       ) VALUES ($1,$2,$3,1,$4)
       ON CONFLICT (canonical_gtin, destination) DO UPDATE SET
         owner_id = EXCLUDED.owner_id,
         fencing_version = rveel_npf_gtin_reservations.fencing_version + 1,
         lease_expires_at = EXCLUDED.lease_expires_at,
         updated_at = NOW()
       WHERE rveel_npf_gtin_reservations.owner_id = EXCLUDED.owner_id
          OR rveel_npf_gtin_reservations.lease_expires_at <= $5
       RETURNING canonical_gtin, destination, owner_id, fencing_version, lease_expires_at`,
      [
        input.identity.primaryReservationKey,
        input.destination,
        input.ownerId,
        expires.toISOString(),
        now.toISOString(),
      ]
    );
    // A concurrent first insert may have committed after the SELECT above.
    // PostgreSQL re-checks the ON CONFLICT predicate against that row; no
    // RETURNING row means the unexpired foreign lease won and must not be stolen.
    if (reserved.rowCount !== 1) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'lease_held' };
    }

    for (const variant of input.identity.variants) {
      const indexed = await client.query(
        `INSERT INTO rveel_npf_gtin_reservation_variants (
           destination, variant_gtin, canonical_gtin
         ) VALUES ($1,$2,$3)
         ON CONFLICT (destination, variant_gtin) DO UPDATE SET
           canonical_gtin = rveel_npf_gtin_reservation_variants.canonical_gtin
         WHERE rveel_npf_gtin_reservation_variants.canonical_gtin = EXCLUDED.canonical_gtin
         RETURNING variant_gtin`,
        [input.destination, variant, input.identity.primaryReservationKey]
      );
      // Handles the concurrent "both saw no row" race without silently losing
      // a variant index to another canonical reservation.
      if (indexed.rowCount !== 1) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'ambiguous_variant', conflicts: [variant] };
      }
    }
    await client.query('COMMIT');
    return { ok: true, lease: mapLease(reserved.rows[0]) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function renewNpfGtinLease(
  db: Pick<Pool | PoolClient, 'query'>,
  input: {
    canonicalGtin: string;
    destination: NpfDestination;
    ownerId: string;
    fencingVersion: number;
    leaseMs?: number;
    now?: Date;
  }
): Promise<ReserveNpfGtinResult> {
  const leaseMs = input.leaseMs ?? 5 * 60 * 1000;
  if (!input.ownerId.trim() || leaseMs < 1_000) throw new Error('npf_reservation_input_invalid');
  const now = input.now ?? new Date();
  const expires = new Date(now.getTime() + leaseMs);
  const result = await db.query(
    `UPDATE rveel_npf_gtin_reservations
        SET fencing_version = fencing_version + 1,
            lease_expires_at = $6,
            updated_at = NOW()
      WHERE canonical_gtin = $1
        AND destination = $2
        AND owner_id = $3
        AND fencing_version = $4
        AND lease_expires_at > $5
      RETURNING canonical_gtin, destination, owner_id, fencing_version, lease_expires_at`,
    [
      input.canonicalGtin,
      input.destination,
      input.ownerId,
      input.fencingVersion,
      now.toISOString(),
      expires.toISOString(),
    ]
  );
  if (result.rowCount !== 1) return { ok: false, reason: 'lease_held' };
  return { ok: true, lease: mapLease(result.rows[0]) };
}

export function reservationFenceAllows(
  lease: NpfGtinLease,
  expected: Pick<NpfGtinLease, 'ownerId' | 'fencingVersion'>,
  now = new Date()
): boolean {
  return (
    lease.ownerId === expected.ownerId &&
    lease.fencingVersion === expected.fencingVersion &&
    lease.leaseExpiresAt.getTime() > now.getTime()
  );
}

export async function assertNpfReservationFence(
  db: Pick<PoolClient, 'query'>,
  input: {
    canonicalGtin: string;
    destination: NpfDestination;
    ownerId: string;
    fencingVersion: number;
    now?: Date;
  }
): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT canonical_gtin, destination, owner_id, fencing_version, lease_expires_at
       FROM rveel_npf_gtin_reservations
      WHERE canonical_gtin = $1 AND destination = $2`,
    [input.canonicalGtin, input.destination]
  );
  return Boolean(
    rows[0] &&
    reservationFenceAllows(
      mapLease(rows[0]),
      { ownerId: input.ownerId, fencingVersion: input.fencingVersion },
      input.now
    )
  );
}

function mapLease(row: any): NpfGtinLease {
  return {
    canonicalGtin: row.canonical_gtin,
    destination: row.destination,
    ownerId: row.owner_id,
    fencingVersion: Number(row.fencing_version),
    leaseExpiresAt: new Date(row.lease_expires_at),
  };
}
