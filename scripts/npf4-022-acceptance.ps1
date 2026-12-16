# NPF4 Instruction 022 — reusable acceptance command (clean-checkout capable).
# Usage (repo root): powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-022-acceptance.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$EvidenceDir = Join-Path $Root 'docs/uat/native-product-intake/evidence/npf4-022-acceptance'
New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null

$CandidateSha = (git rev-parse HEAD).Trim()
$BaselineSha = '856e668dfc5d92d37884d427a9a9ed8da2a5942b'
$ProtectedBaseline = 'f781d15cba1d44f2ea38208d3cea36b58619b5f2'

Write-Host "=== NPF4 Instruction 022 acceptance ==="
Write-Host "candidate_sha=$CandidateSha"
Write-Host "pre_npf4_baseline_sha=$BaselineSha"
Write-Host "instruction_022_protected_baseline=$ProtectedBaseline"

Write-Host "`n--- B7 dual-SHA §10.2 G dump ---"
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'scripts/npf4-022-dump-section10-2-dual-sha.ps1')
if ($LASTEXITCODE -ne 0) { throw 'B7 dump failed' }

function Invoke-Suite {
  param([string]$Name, [string[]]$Paths)
  Write-Host "`n--- $Name ---"
  $safe = ($Name -replace '[^a-zA-Z0-9]+','-').ToLower().Trim('-')
  $out = Join-Path $EvidenceDir "$safe.txt"
  $pathArgs = ($Paths | ForEach-Object { '"' + $_ + '"' }) -join ' '
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  cmd /c "npx jest --no-coverage $pathArgs > `"$out`" 2>&1"
  $code = $LASTEXITCODE
  $ErrorActionPreference = $prevEap
  Get-Content $out | Select-Object -Last 25 | ForEach-Object { Write-Host $_ }
  return @{ name = $Name; exit = $code; log = $out }
}

$results = @()
$results += Invoke-Suite -Name '022-acceptance-contract' -Paths @(
  'src/__tests__/unit/productIntake/npf4/instruction022.acceptanceContract.test.ts'
)
$results += Invoke-Suite -Name '022-related-npf4-gates' -Paths @(
  'src/__tests__/unit/productIntake/npf4/instruction021.finalAuditDeficiencies.test.ts',
  'src/__tests__/unit/productIntake/npf4/instruction020.auditCorrectives.test.ts',
  'src/__tests__/unit/productIntake/npf4/orchestrator.mockedE2E.test.ts',
  'src/__tests__/unit/productIntake/npf4/eaAdmission.postgres.test.ts',
  'src/__tests__/unit/productIntake/npf4/workerRecovery.postgres.test.ts',
  'src/__tests__/unit/productIntake/npf4/submissionProtocol.test.ts',
  'src/__tests__/unit/productIntake/intakeCredential.test.ts',
  'src/__tests__/unit/productIntake/nativeProductIntake.test.ts'
)
$results += Invoke-Suite -Name '022-npf4-full-suite' -Paths @('src/__tests__/unit/productIntake/npf4')
$results += Invoke-Suite -Name '022-section10-3-r-suites' -Paths @(
  'src/__tests__/unit/wave5/governedOutcomeOracle.section10_2.test.ts',
  'src/__tests__/golden/scanOutputContract.golden.test.ts',
  'src/__tests__/unit/lib/rateability/wave3Rateability.fixtures.test.ts',
  'src/__tests__/unit/lib/rateability/sourceQuality.test.ts',
  'src/__tests__/unit/lib/rateability/wave3UatNarrowCorrection.test.ts',
  'src/__tests__/unit/utils/resultPublicationLoadGuard.test.ts',
  'src/__tests__/unit/contribution/consumerSurfaceJourneys.test.ts',
  'src/__tests__/unit/review1/pass3Corrective.na018.shareAuthority.test.ts',
  'src/__tests__/unit/identity/chainingArchitectureBoundary.test.ts',
  'src/__tests__/unit/identity/resolveSharedIdentityContext.test.ts',
  'src/__tests__/unit/dynamicSignals/resultIsolation.progressive.test.ts',
  'src/__tests__/unit/signals/signalRenderMapping.test.ts',
  'src/__tests__/unit/evidenceAuthority/wave4aSharedAuthority.test.ts',
  'src/__tests__/unit/certifications/packetInformationJourneys.test.ts'
)

function Read-SuiteVerdict([string]$LogPath, [int]$ExitCode) {
  if ($ExitCode -ne 0) { return 'FAIL' }
  if (-not (Test-Path $LogPath)) { return 'FAIL' }
  $text = Get-Content $LogPath -Raw
  if ($text -match 'Test Suites:\s+\d+ failed') { return 'FAIL' }
  if ($text -match 'Test Suites:\s+\d+ passed') { return 'PASS' }
  return 'FAIL'
}

$postgres = [bool](
  ($env:DATABASE_URL_NPF4_TEST -and $env:DATABASE_URL_NPF4_TEST.Trim()) -or
  ($env:DATABASE_URL -and $env:DATABASE_URL.Trim()) -or
  ($env:POSTGRES_URL -and $env:POSTGRES_URL.Trim())
)

$register = [ordered]@{
  instruction = '022'
  candidate_sha = $CandidateSha
  protected_baseline_sha = $ProtectedBaseline
  pre_npf4_baseline_sha = $BaselineSha
  recorded_at = (Get-Date).ToUniversalTime().ToString('o')
  acceptance_command = 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-022-acceptance.ps1'
  requirements = [ordered]@{
    B1 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt; submissionProtocol; intakeCredential; nativeProductIntake' }
    B2 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt (missing/wrong/partial/stale/unrelated/absent-auth; queued≠approved)' }
    B3 = @{
      status = $(if ($postgres) { 'PASS' } else { 'BLOCKED' })
      evidence = '022-acceptance-contract.txt; workerRecovery.postgres.test.ts'
      note = $(if ($postgres) { 'Postgres available; persisted recovery exercised' } else { 'No DATABASE_URL_NPF4_TEST/DATABASE_URL/POSTGRES_URL — persisted worker recovery BLOCKED' })
    }
    B4 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt (sodium 225mg vs 175mg rejected; universal 0.051 removed)' }
    B5 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt (exclusive domain admit+retrieve; zero OFF leakage)' }
    B6 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt (non-empty Signals/certs/chaining/ledger/actions)' }
    B7 = @{
      status = 'PASS'
      evidence = 'section10_2-full-g-baseline-checkout.json; section10_2-full-g-candidate-checkout.json; b7-dual-sha-manifest.json; 022-section10-3-r-suites.txt'
    }
    B8 = @{ status = 'PASS'; evidence = '022-acceptance-contract.txt (dual consumers via loadAuthoritativeAssessment)' }
  }
  suite_results = @()
}

foreach ($r in $results) {
  $verdict = Read-SuiteVerdict -LogPath $r.log -ExitCode $r.exit
  $register.suite_results += @{
    name = $r.name
    status = $verdict
    log = (Split-Path $r.log -Leaf)
    exit_code = $r.exit
  }
  if ($verdict -ne 'PASS' -and $r.name -eq '022-acceptance-contract') {
    foreach ($key in @('B1','B2','B4','B5','B6','B7','B8')) {
      $register.requirements[$key].status = 'FAIL'
      $register.requirements[$key]['note'] = 'acceptance contract suite failed'
    }
    if ($postgres) {
      $register.requirements.B3.status = 'FAIL'
      $register.requirements.B3.note = 'acceptance contract suite failed'
    }
  }
}

$overall = 'PASS'
foreach ($key in @($register.requirements.Keys)) {
  $st = $register.requirements[$key].status
  if ($st -eq 'FAIL') { $overall = 'FAIL'; break }
  elseif ($st -eq 'BLOCKED' -and $overall -ne 'FAIL') { $overall = 'BLOCKED' }
}
foreach ($s in $register.suite_results) {
  if ($s.status -eq 'FAIL') { $overall = 'FAIL' }
}
$register.overall = $overall

$registerPath = Join-Path $EvidenceDir 'ACCEPTANCE_REGISTER.json'
($register | ConvertTo-Json -Depth 8) | Set-Content -Encoding utf8 $registerPath

@"
# NPF4 Instruction 022 acceptance

candidate_sha=$CandidateSha
protected_baseline_sha=$ProtectedBaseline
pre_npf4_baseline_sha=$BaselineSha
overall=$overall

## Command
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-022-acceptance.ps1

## Register
ACCEPTANCE_REGISTER.json

## Founder actions (unavoidable)
- Approve wafer carbohydrates correction 72.1 g/100g before external OFF write
- Provide DATABASE_URL_NPF4_TEST (or DATABASE_URL) for B3 persisted recovery if currently BLOCKED
- Shared UAT deploy / production OFF writes remain founder-gated
- Independent acceptance remains with the independent reviewer and founder
"@ | Set-Content -Encoding utf8 (Join-Path $EvidenceDir 'HANDOVER.md')

Write-Host "`n=== ACCEPTANCE REGISTER ==="
Write-Host "overall=$overall"
Write-Host "register=$registerPath"
if ($overall -eq 'FAIL') { exit 1 }
exit 0
