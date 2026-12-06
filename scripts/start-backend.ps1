$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

$root = (Get-Location).Path

docker compose up -d --wait

if ($LASTEXITCODE -ne 0) {
    throw "Docker startup failed"
}

$env:ADMIT_CARD_DIRECTORY = Join-Path $root "generated\admit-cards"
$env:SCAN_STORAGE_DIRECTORY = Join-Path $root "generated\scans"

$services = @(
    "services/application-finance",
    "services/exam-operations",
    "services/evaluation",
    "services/publication",
    "services/notification",
    "apps/gateway"
)

foreach ($service in $services) {
    Start-Process powershell `
        -WorkingDirectory $root `
        -ArgumentList "-NoExit", "-Command", "npm run dev -w $service"
}

Write-Host "Backend startup commands launched." -ForegroundColor Green
