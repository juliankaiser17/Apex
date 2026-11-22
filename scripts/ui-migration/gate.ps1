param([string[]]$Steps = @('tsc','lint','build','e2e1','e2e2','guard','postlink','claim','sql','costsql','secsql','quota','prosql','creatorsql','profsql','accdel','webhook','scanner','protected'))
# Full gate for one finished item (APEX_NEXT_SESSION_PROMPT section 1). Each step's output goes to its own file in
# docs/ui-migration/test-runs/gate/ (untracked), one summary line per step. Edit nothing in the repo while it runs
# (the e2e dev server reloads on file changes).
#   powershell -ExecutionPolicy Bypass -File scripts\ui-migration\gate.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\ui-migration\gate.ps1 -Steps tsc,lint,build
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
$o = Join-Path $repo 'docs\ui-migration\test-runs\gate'
New-Item -ItemType Directory -Force $o | Out-Null
$sum = Join-Path $o 'summary.txt'
"gate $(Get-Date -Format s) steps=$($Steps -join ',')" | Out-File $sum
function Step($name, [scriptblock]$cmd) {
  & $cmd *> (Join-Path $o "$name.txt")
  $line = "$name exit=$LASTEXITCODE"
  $line | Out-File -Append $sum
  Write-Host $line
}
foreach ($s in ($Steps | ForEach-Object { $_ -split ',' })) {
  switch ($s) {
    'tsc'       { Step tsc { npx tsc -b } }
    'lint'      { Step lint { npm run lint } }
    'build'     { Step build { npm run build } }
    'e2e1'      { $env:UI_E2E_PART = '1'; Step e2e1 { npm run test:ui:e2e }; Remove-Item Env:UI_E2E_PART }
    'e2e2'      { $env:UI_E2E_PART = '2'; Step e2e2 { npm run test:ui:e2e }; Remove-Item Env:UI_E2E_PART }
    'guard'     { Step guard { npm run test:guard } }
    'postlink'  { Step postlink { node scripts/ui-migration/test-post-preview.mjs } }
    'claim'     { Step claim { node scripts/ui-migration/test-missions-claim.mjs } }
    'sql'       { Step sql { node scripts/ui-migration/test-location-sql.mjs } }
    'costsql'   { Step costsql { node scripts/ui-migration/test-cost-guards-sql.mjs } }
    'secsql'    { Step secsql { node scripts/ui-migration/test-security-fixes-sql.mjs } }
    'quota'     { Step quota { node scripts/ui-migration/test-scan-quota.mjs } }
    'prosql'    { Step prosql { node scripts/ui-migration/test-apex-pro-sql.mjs } }
    'creatorsql' { Step creatorsql { node scripts/ui-migration/test-creator-attribution-sql.mjs } }
    'profsql'   { Step profsql { node scripts/ui-migration/test-profile-columns-sql.mjs } }
    'accdel'    { Step accdel { node scripts/ui-migration/test-account-delete.mjs } }
    'webhook'   { Step webhook { node scripts/ui-migration/test-revenuecat-webhook.mjs } }
    'scanner'   { Step scanner { npm run test:scanner -- --compare docs/ui-migration/baseline/scanner/summary.json } }
    'protected' { Step protected { npm run check:protected } }
  }
}
Write-Host "GATE-DONE (outputs: $o)"
