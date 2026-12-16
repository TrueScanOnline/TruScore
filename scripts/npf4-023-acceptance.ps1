# NPF4 Instruction 023 — integrated acceptance (dedicated NPF4 UAT runtime).
# Usage (repo root): powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-023-acceptance.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$EvidenceDir = Join-Path $Root 'docs/uat/native-product-intake/evidence/npf4-023-integrated-acceptance'
New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null

$CandidateSha = (git rev-parse HEAD).Trim()
$ProtectedBaseline = '75dfeb9852405a4b9eff2f946ac3064523235e6a'
$PreNpf4Baseline = '856e668dfc5d92d37884d427a9a9ed8da2a5942b'

Write-Host "=== NPF4 Instruction 023 integrated acceptance ==="
Write-Host "candidate_sha=$CandidateSha"
Write-Host "protected_baseline_sha=$ProtectedBaseline"
Write-Host "pre_npf4_baseline_sha=$PreNpf4Baseline"

# Load NPF4 runtime env if present (does not print secrets).
foreach ($envFile in @(
  (Join-Path $Root '.env.npf4.runtime5'),
  (Join-Path $Root '.env.npf4.runtime'),
  (Join-Path $Root '.env.npf4.devpull')
)) {
  if (-not (Test-Path $envFile)) { continue }
  Get-Content $envFile | ForEach-Object {
    if ($_ -match '^(DATABASE_URL|POSTGRES_URL|NPF_BACKEND_ORIGIN)=(.*)$') {
      $name = $Matches[1]
      $val = $Matches[2].Trim().Trim('"').Trim("'")
      if (-not [string]::IsNullOrWhiteSpace($val) -and -not [Environment]::GetEnvironmentVariable($name)) {
        [Environment]::SetEnvironmentVariable($name, $val)
      }
    }
  }
  break
}
if (-not $env:DATABASE_URL_NPF4_TEST -and $env:DATABASE_URL) {
  $env:DATABASE_URL_NPF4_TEST = $env:DATABASE_URL
}
$env:OFF_LIVE_WRITE_EXECUTE = '0'
$env:NPF_PUBLIC_OFF_WRITES = '0'
$BackendOrigin = if ($env:NPF_BACKEND_ORIGIN) { $env:NPF_BACKEND_ORIGIN.TrimEnd('/') } else { 'https://truscoreapi-npf4-uat.vercel.app' }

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
  Get-Content $out | Select-Object -Last 30 | ForEach-Object { Write-Host $_ }
  return @{ name = $Name; exit = $code; log = $out }
}

function Read-SuiteVerdict([string]$LogPath, [int]$ExitCode) {
  if ($ExitCode -ne 0) { return 'FAIL' }
  if (-not (Test-Path $LogPath)) { return 'FAIL' }
  $text = Get-Content $LogPath -Raw
  if ($text -match 'Test Suites:\s+\d+ failed') { return 'FAIL' }
  if ($text -match 'Test Suites:\s+\d+ passed') { return 'PASS' }
  return 'FAIL'
}

# Fresh requirement log for this acceptance run.
$reqLog = Join-Path $EvidenceDir 'requirement-results.jsonl'
if (Test-Path $reqLog) { Remove-Item $reqLog -Force }

$results = @()
$results += Invoke-Suite -Name '023-integrated-acceptance' -Paths @(
  'src/__tests__/unit/productIntake/npf4/instruction023.integratedAcceptance.test.ts'
)
$results += Invoke-Suite -Name '023-baseline-022-contract' -Paths @(
  'src/__tests__/unit/productIntake/npf4/instruction022.acceptanceContract.test.ts'
)
$results += Invoke-Suite -Name '023-baseline-regression-r' -Paths @(
  'src/__tests__/unit/wave5/governedOutcomeOracle.section10_2.test.ts',
  'src/__tests__/unit/identity/resolveSharedIdentityContext.test.ts',
  'src/__tests__/unit/signals/signalRenderMapping.test.ts',
  'src/__tests__/unit/dynamicSignals/resultIsolation.progressive.test.ts',
  'src/__tests__/unit/utils/resultPublicationLoadGuard.test.ts',
  'src/__tests__/unit/certifications/packetInformationJourneys.test.ts'
)

# Independent deployed-API probe (submissionKey on live snapshot).
$probeBarcode = '9397383005114'
$probePath = Join-Path $EvidenceDir 'deployed-api-snapshot-probe.json'
try {
  $probe = Invoke-WebRequest -Uri "$BackendOrigin/api/evidence-authority?barcode=$probeBarcode" -Method GET -UseBasicParsing -TimeoutSec 45
  $probe.Content | Set-Content -Encoding utf8 $probePath
  Write-Host "probe_status=$($probe.StatusCode) probe=$probePath"
} catch {
  @{ error = $_.Exception.Message; origin = $BackendOrigin; barcode = $probeBarcode } | ConvertTo-Json | Set-Content -Encoding utf8 $probePath
  Write-Host "probe_failed=$($_.Exception.Message)"
}

# Map assertion ids → B1–B8. Untested defaults to BLOCKED (never PASS).
$assertionMap = [ordered]@{
  B1 = @('B1_dual_credential_sessions')
  B2 = @('B2_submission_scoped_snapshot')
  B3 = @('B3_persisted_recovery')
  B4 = @('B4_nutrient_precision_integrated')
  B5 = @('B5_exclusive_via_persistent_ea', 'A_exclusive_domains_ea_only')
  B6 = @('B6_nonempty_signals_identity')
  B7 = @('B7_full_g_nonempty_fixtures')
  B8 = @('B8_dual_consumer_deployed_api')
}

$assertionStatus = @{}
if (Test-Path $reqLog) {
  Get-Content $reqLog | ForEach-Object {
    if (-not $_.Trim()) { return }
    $row = $_ | ConvertFrom-Json
    $assertionStatus[$row.id] = $row
  }
}

function Resolve-Requirement([string[]]$Ids) {
  $details = @()
  $saw = $false
  $fail = $false
  foreach ($id in $Ids) {
    if (-not $assertionStatus.ContainsKey($id)) { continue }
    $saw = $true
    $st = [string]$assertionStatus[$id].status
    $details += "$id=$st"
    if ($st -eq 'FAIL') { $fail = $true }
    elseif ($st -ne 'PASS') { $fail = $true }
  }
  if (-not $saw) {
    return @{ status = 'BLOCKED'; evidence = ($Ids -join ', '); note = 'no requirement-level assertion recorded' }
  }
  if ($fail) {
    return @{ status = 'FAIL'; evidence = ($details -join '; ') }
  }
  return @{ status = 'PASS'; evidence = ($details -join '; ') }
}

$requirements = [ordered]@{}
foreach ($key in $assertionMap.Keys) {
  $requirements[$key] = Resolve-Requirement -Ids $assertionMap[$key]
}

$suite_results = @()
foreach ($r in $results) {
  $verdict = Read-SuiteVerdict -LogPath $r.log -ExitCode $r.exit
  $suite_results += @{
    name = $r.name
    status = $verdict
    log = (Split-Path $r.log -Leaf)
    exit_code = $r.exit
  }
  if ($verdict -eq 'FAIL' -and $r.name -eq '023-integrated-acceptance') {
    foreach ($key in @('B1','B2','B3','B4','B5','B6','B7','B8')) {
      if ($requirements[$key].status -eq 'PASS') {
        $requirements[$key].status = 'FAIL'
        $requirements[$key]['note'] = 'integrated suite failed after assertion write'
      }
    }
  }
}

$overall = 'PASS'
foreach ($key in @($requirements.Keys)) {
  $st = $requirements[$key].status
  if ($st -eq 'FAIL') { $overall = 'FAIL'; break }
  elseif ($st -eq 'BLOCKED' -and $overall -ne 'FAIL') { $overall = 'BLOCKED' }
}
foreach ($s in $suite_results) {
  if ($s.status -eq 'FAIL') { $overall = 'FAIL' }
}

$register = [ordered]@{
  instruction = '023'
  candidate_sha = $CandidateSha
  protected_baseline_sha = $ProtectedBaseline
  pre_npf4_baseline_sha = $PreNpf4Baseline
  recorded_at = (Get-Date).ToUniversalTime().ToString('o')
  acceptance_command = 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-023-acceptance.ps1'
  backend_origin = $BackendOrigin
  deployment_probe = 'deployed-api-snapshot-probe.json'
  public_off_writes = 'disabled'
  requirements = $requirements
  suite_results = $suite_results
  overall = $overall
}

$registerPath = Join-Path $EvidenceDir 'ACCEPTANCE_REGISTER.json'
($register | ConvertTo-Json -Depth 8) | Set-Content -Encoding utf8 $registerPath

@"
# NPF4 Instruction 023 — integrated acceptance handover

Cursor / register PASS is **not** independent acceptance.

## Acceptance command

``````text
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-023-acceptance.ps1
``````

## Endpoints

- Dedicated NPF4 UAT API: ``$BackendOrigin``
- Evidence Authority GET: ``$BackendOrigin/api/evidence-authority?barcode=<gtin>``
- Evidence Authority POST actions: ``issue-credential`` (and governed admission via persistent EA store)

## Register

``ACCEPTANCE_REGISTER.json`` — B1–B8 from requirement-level assertions; untested = BLOCKED.

## Raw evidence

- ``023-integrated-acceptance.txt``
- ``023-baseline-022-contract.txt``
- ``023-baseline-regression-r.txt``
- ``requirement-results.jsonl``
- ``deployed-api-snapshot-probe.json``

## Genuine unavoidable founder actions

1. Approve wafer carbohydrates correction **72.1 g/100g** (preserve exact pack wording) before any external OFF write.
2. Authorise any shared UAT deploy / production OFF write separately (none performed; ``OFF_LIVE_WRITE_EXECUTE=0`` forced in acceptance).
3. Independent acceptance remains exclusively with the independent reviewer and founder.
4. Staging OFF account credentials for live staging create remain founder-gated if product-create against OFF staging is required.
"@ | Set-Content -Encoding utf8 (Join-Path $EvidenceDir 'HANDOVER.md')

@"
NPF4 Instruction 023
protected_baseline=$ProtectedBaseline
candidate_sha=$CandidateSha
backend_origin=$BackendOrigin
acceptance_command=powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-023-acceptance.ps1
"@ | Set-Content -Encoding utf8 (Join-Path $EvidenceDir 'TEST_COMMANDS.txt')

@"
# Instruction 023 change manifest

- ``src/evidenceAuthority/authority.ts`` — include ``submissionKey`` on ``offDispatch`` snapshot rows
- ``src/evidenceAuthority/types.ts`` — ``SharedEvidenceSnapshot.offDispatch.submissionKey``
- ``backend/vercel/lib/npfOffFieldsPublication.ts`` — require exact ``submissionKey`` match (no unscoped fallback)
- ``src/__tests__/unit/productIntake/npf4/instruction023.integratedAcceptance.test.ts`` — integrated runtime acceptance
- ``scripts/npf4-023-acceptance.ps1`` — reusable acceptance command
- evidence under ``docs/uat/native-product-intake/evidence/npf4-023-integrated-acceptance/``
"@ | Set-Content -Encoding utf8 (Join-Path $EvidenceDir 'CHANGE_MANIFEST.md')

Write-Host "`n=== ACCEPTANCE REGISTER ==="
Write-Host "overall=$overall"
Write-Host "register=$registerPath"
Write-Host "backend_origin=$BackendOrigin"
if ($overall -eq 'FAIL') { exit 1 }
exit 0
