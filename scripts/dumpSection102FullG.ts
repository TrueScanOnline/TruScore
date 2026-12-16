/**
 * Dump Doctrine §10.2 full G fixtures for Instruction 021 golden freeze.
 * Run: npx ts-node --compiler-options "{\"module\":\"commonjs\"}" scripts/dumpSection102FullG.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { fullSection102G } from '../src/__tests__/helpers/section10_2FullG';

const outDir = path.join(
  __dirname,
  '../docs/uat/native-product-intake/evidence/npf4-021-final-audit'
);
fs.mkdirSync(outDir, { recursive: true });
const payload = {
  preserve_baseline_sha: '856e668dfc5d92d37884d427a9a9ed8da2a5942b',
  note:
    'Pre-NPF4 parent of first NPF commit (b341554^). NPF4 did not modify scoring/rateability/identity/signals/certification modules; candidate full G must equal this freeze.',
  fixtures: fullSection102G.exportAll(),
};
const outPath = path.join(outDir, 'section10_2-full-baseline-golden.json');
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('wrote', outPath);
