# NPF4 Instruction 022 B7 — dump full §10.2 G at real baseline + candidate checkouts.
# Does NOT generate baseline from candidate code.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$BaselineSha = '856e668dfc5d92d37884d427a9a9ed8da2a5942b'
$CandidateSha = (git rev-parse HEAD).Trim()
$EvidenceDir = Join-Path $Root 'docs/uat/native-product-intake/evidence/npf4-022-acceptance'
New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null

$Worktree = Join-Path (Split-Path -Parent $Root) 'npf4-022-baseline-worktree'
$DumpRel = 'src/__tests__/unit/productIntake/npf4/_tmpDumpFullG022.test.ts'
$HelperRel = 'src/__tests__/helpers/section10_2FullG.ts'
$CompactRel = 'src/__tests__/helpers/section10_2CompactG.ts'

function Write-DumpTest([string]$TargetRoot, [string]$OutFile, [string]$CheckoutSha) {
  $dumpPath = Join-Path $TargetRoot $DumpRel
  $helperDir = Split-Path (Join-Path $TargetRoot $HelperRel) -Parent
  New-Item -ItemType Directory -Force -Path $helperDir | Out-Null
  New-Item -ItemType Directory -Force -Path (Split-Path $dumpPath -Parent) | Out-Null

  # Copy exporter helpers from candidate into the foreign checkout (test harness only).
  if ($TargetRoot -ne $Root) {
    Copy-Item -Force (Join-Path $Root $HelperRel) (Join-Path $TargetRoot $HelperRel)
    Copy-Item -Force (Join-Path $Root $CompactRel) (Join-Path $TargetRoot $CompactRel)
  }

  $escapedOut = $OutFile.Replace('\', '/')
  @"
import * as fs from 'fs';
import * as path from 'path';
import { fullSection102G } from '../../../helpers/section10_2FullG';

describe('022 B7 dump full G', () => {
  it('writes checkout artefact', () => {
    const payload = {
      checkout_sha: '$CheckoutSha',
      generated_by_sha: '$CheckoutSha',
      recorded_at: new Date().toISOString(),
      fixtures: fullSection102G.exportAll(),
    };
    fs.mkdirSync(path.dirname('$escapedOut'), { recursive: true });
    fs.writeFileSync('$escapedOut', JSON.stringify(payload, null, 2) + '\n');
    expect(Object.keys(payload.fixtures).length).toBeGreaterThan(0);
  });
});
"@ | Set-Content -Encoding utf8 $dumpPath
}

function Ensure-JestRuntime([string]$TargetRoot) {
  # Real checkout must use that tree's sources; Jest/babel presets come from the candidate install.
  $nm = Join-Path $TargetRoot 'node_modules'
  if (-not (Test-Path $nm)) {
    cmd /c mklink /J "$nm" "$(Join-Path $Root 'node_modules')" | Out-Null
  }
  foreach ($cfg in @('jest.config.js', 'babel.config.js', 'tsconfig.json')) {
    $src = Join-Path $Root $cfg
    $dst = Join-Path $TargetRoot $cfg
    if ((Test-Path $src) -and -not (Test-Path $dst)) {
      Copy-Item -Force $src $dst
    }
  }
}

function Invoke-Dump([string]$TargetRoot, [string]$Label) {
  Ensure-JestRuntime -TargetRoot $TargetRoot
  Push-Location $TargetRoot
  try {
    Write-Host "DUMP[$Label] cwd=$TargetRoot sha=$(git rev-parse HEAD)"
    npx jest --no-coverage $DumpRel
    if ($LASTEXITCODE -ne 0) { throw "Dump failed for $Label" }
  } finally {
    Pop-Location
    $tmp = Join-Path $TargetRoot $DumpRel
    if (Test-Path $tmp) { Remove-Item -Force $tmp }
  }
}

# --- Baseline real checkout ---
if (Test-Path $Worktree) {
  git -C $Worktree rev-parse HEAD | Out-Null
} else {
  git worktree add $Worktree $BaselineSha
}
$actualBaseline = (git -C $Worktree rev-parse HEAD).Trim()
if ($actualBaseline -ne $BaselineSha) {
  throw "Baseline worktree SHA mismatch: $actualBaseline != $BaselineSha"
}

$baselineOut = Join-Path $EvidenceDir 'section10_2-full-g-baseline-checkout.json'
Write-DumpTest -TargetRoot $Worktree -OutFile $baselineOut -CheckoutSha $BaselineSha
Invoke-Dump -TargetRoot $Worktree -Label 'baseline'

# --- Candidate current checkout ---
$candidateOut = Join-Path $EvidenceDir 'section10_2-full-g-candidate-checkout.json'
Write-DumpTest -TargetRoot $Root -OutFile $candidateOut -CheckoutSha $CandidateSha
Invoke-Dump -TargetRoot $Root -Label 'candidate'

# Record SHA manifest
@{
  baseline_checkout_sha = $BaselineSha
  candidate_checkout_sha = $CandidateSha
  baseline_artefact = 'section10_2-full-g-baseline-checkout.json'
  candidate_artefact = 'section10_2-full-g-candidate-checkout.json'
  method = 'git worktree checkout + identical fullSection102G exporter harness; fixtures computed by each checkout tree'
} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $EvidenceDir 'b7-dual-sha-manifest.json')

Write-Host "B7 dual-SHA dump complete"
Write-Host "baseline=$BaselineSha"
Write-Host "candidate=$CandidateSha"
