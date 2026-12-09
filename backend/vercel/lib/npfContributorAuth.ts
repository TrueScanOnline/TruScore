import { createHash, timingSafeEqual } from 'crypto';
import type { Pool } from 'pg';
import { EvidenceAuthority } from '../truescan-src/evidenceAuthority/authority';
import { PostgresAuthorityStore } from './evidenceAuthorityPg';
import { founderContributorAllowlistAuthorizes } from './mvpContributionInputPolicy';

let authorityPromise: Promise<EvidenceAuthority> | null = null;

function configuredConnectionString(): string {
  const value = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!value) throw new Error('evidence_authority_database_unconfigured');
  return value;
}

export async function npfPool(): Promise<Pool> {
  const { Pool } = await import('pg');
  const connectionString = configuredConnectionString();
  return new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
    max: 5,
  });
}

async function authority(): Promise<EvidenceAuthority> {
  if (!authorityPromise) {
    authorityPromise = (async () => {
      const pool = await npfPool();
      const authorityEnv =
        process.env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production' ? 'production' : 'uat';
      return new EvidenceAuthority(new PostgresAuthorityStore(pool), {
        authorityEnv,
        founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
      });
    })();
  }
  return authorityPromise;
}

export function bearerToken(headers: Record<string, unknown>): string | null {
  const header = headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value !== 'string' || !value.toLowerCase().startsWith('bearer ')) return null;
  return value.slice(7).trim() || null;
}

export async function authenticateNpfContributor(
  headers: Record<string, unknown>
): Promise<string | null> {
  return (await authority()).authenticate(bearerToken(headers));
}

function equalSecret(left: unknown, right: string | undefined): boolean {
  const supplied = Array.isArray(left) ? left[0] : left;
  if (typeof supplied !== 'string' || !right || right.length < 8) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function reviewerAllowlistAuthorizes(contributorId: string): boolean {
  const raw = [
    process.env.NPF_REVIEWER_CONTRIBUTOR_ALLOWLIST,
    process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST,
  ]
    .filter(Boolean)
    .join(',');
  return founderContributorAllowlistAuthorizes(contributorId, raw);
}

export type NpfAuthenticatedActor = {
  reviewerId: string;
  contributorId: string | null;
  via: 'founder_admin' | 'reviewer_allowlist';
};

export async function authenticateNpfReviewer(
  headers: Record<string, unknown>
): Promise<NpfAuthenticatedActor | null> {
  if (equalSecret(headers['x-rveel-founder-admin'], process.env.RVEEL_FOUNDER_ADMIN_TOKEN)) {
    return {
      reviewerId: createHash('sha256')
        .update('npf-reviewer:founder-admin')
        .digest('hex'),
      contributorId: null,
      via: 'founder_admin',
    };
  }
  const contributorId = await authenticateNpfContributor(headers);
  if (!contributorId || !reviewerAllowlistAuthorizes(contributorId)) return null;
  return {
    reviewerId: createHash('sha256')
      .update(`npf-reviewer:${contributorId}`)
      .digest('hex'),
    contributorId,
    via: 'reviewer_allowlist',
  };
}

