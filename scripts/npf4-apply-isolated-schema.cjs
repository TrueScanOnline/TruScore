/**
 * Apply EA + NPF schemas to DATABASE_URL (isolated NPF4 Neon only).
 * Does not print connection strings.
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('../backend/vercel/node_modules/pg');

function loadEnvLocal() {
  const file = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^(DATABASE_URL|DATABASE_URL_UNPOOLED)=(.*)$/.exec(line.trim());
    if (!match) continue;
    process.env[match[1]] = match[2].replace(/^"|"$/g, '');
  }
}

async function main() {
  loadEnvLocal();
  const connectionString =
    process.env.DATABASE_URL_NPF4_TEST ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL missing');
  if (/truscoreapi-uat|production/i.test(connectionString) && !/neon\.tech/i.test(connectionString)) {
    throw new Error('refusing non-isolated database identity');
  }
  // Neon claim project ids are ephemeral; still require neon.tech host.
  if (!/neon\.tech/i.test(connectionString)) {
    throw new Error('isolated NPF4 schema apply requires neon.tech DATABASE_URL');
  }

  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 2,
  });

  const sqlPath = path.join(
    __dirname,
    '..',
    'db',
    'migrations',
    '20260928_wave4a_evidence_authority.sql'
  );
  await pool.query(fs.readFileSync(sqlPath, 'utf8'));

  // Apply additional EA schema from schemaSql if newer (idempotent IF NOT EXISTS).
  const schemaSqlModule = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'evidenceAuthority', 'schemaSql.ts'),
    'utf8'
  );
  const extracted = /export const EVIDENCE_AUTHORITY_SCHEMA_SQL = `([\s\S]*?)`;/.exec(schemaSqlModule);
  if (extracted) await pool.query(extracted[1]);

  const check = await pool.query(`SELECT to_regclass('public.evidence_versions') AS relation`);
  if (!check.rows[0]?.relation) throw new Error('evidence_versions missing after migrate');
  console.log('npf4_isolated_schema_ready', String(check.rows[0].relation));
  await pool.end();
}

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
