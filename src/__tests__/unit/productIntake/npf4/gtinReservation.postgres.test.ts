/** @jest-environment node */

import { chooseNpfGtinIdentity } from '../../../../../backend/vercel/lib/npfGtinIdentity';
import {
  ensureNpfGtinReservationSchema,
  reserveNpfGtin,
} from '../../../../../backend/vercel/lib/npfGtinReservation';

const connectionString =
  process.env.DATABASE_URL_NPF4_TEST?.trim() || process.env.POSTGRES_URL?.trim() || '';
const postgresDescribe = connectionString ? describe : describe.skip;

if (!connectionString) {
  console.warn(
    '[npf4-postgres-test-skipped] Set DATABASE_URL_NPF4_TEST (preferred) or POSTGRES_URL to run the real concurrent GTIN reservation test.'
  );
}

postgresDescribe('NPF GTIN reservation concurrency (real Postgres)', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
    max: 4,
  });
  const canonicalGtin = `91${String(Date.now()).slice(-11)}`;
  const identity = chooseNpfGtinIdentity(canonicalGtin);

  beforeAll(async () => {
    await ensureNpfGtinReservationSchema(pool);
  });

  afterAll(async () => {
    await pool.query(
      `DELETE FROM rveel_npf_gtin_reservation_variants
        WHERE destination = 'staging' AND canonical_gtin = $1`,
      [identity.primaryReservationKey]
    );
    await pool.query(
      `DELETE FROM rveel_npf_gtin_reservations
        WHERE destination = 'staging' AND canonical_gtin = $1`,
      [identity.primaryReservationKey]
    );
    await pool.end();
  });

  it('lets exactly one concurrent first owner acquire the unexpired lease', async () => {
    const now = new Date();
    const [first, second] = await Promise.all([
      reserveNpfGtin(pool, {
        identity,
        destination: 'staging',
        ownerId: 'concurrent-owner-a',
        leaseMs: 60_000,
        now,
      }),
      reserveNpfGtin(pool, {
        identity,
        destination: 'staging',
        ownerId: 'concurrent-owner-b',
        leaseMs: 60_000,
        now,
      }),
    ]);

    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    const loser = first.ok ? second : first;
    expect(loser).toEqual({ ok: false, reason: 'lease_held' });

    const winner = first.ok ? first : second.ok ? second : null;
    expect(winner?.ok).toBe(true);
    if (!winner?.ok) throw new Error('npf_concurrent_reservation_missing_winner');

    const foreign = await reserveNpfGtin(pool, {
      identity,
      destination: 'staging',
      ownerId: winner.lease.ownerId === 'concurrent-owner-a'
        ? 'concurrent-owner-b'
        : 'concurrent-owner-a',
      leaseMs: 60_000,
      now: new Date(now.getTime() + 1_000),
    });
    expect(foreign).toEqual({ ok: false, reason: 'lease_held' });
  });
});
