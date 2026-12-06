$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

$results = [ordered]@{}

function Invoke-Scenario {
    param(
        [string]$Name,
        [string]$Script
    )

    Write-Host "`n=== $Name ===" -ForegroundColor Cyan

    if (-not (Test-Path $Script)) {
        $results[$Name] = "MISSING"
        return
    }

    try {
        npx tsx $Script

        if ($LASTEXITCODE -ne 0) {
            throw "Scenario failed"
        }

        $results[$Name] = "PASS"
    } catch {
        $results[$Name] = "FAIL"
        Write-Host $_.Exception.Message -ForegroundColor Red
    }
}

Invoke-Scenario `
    "P0-2: Allocation benchmark" `
    "scripts/benchmark-allocation.ts"

Invoke-Scenario `
    "P0-7: Resumable upload" `
    "scripts/test-resumable-upload.ts"

Invoke-Scenario `
    "P0-10: Revised answer key" `
    "scripts/test-rescoring.ts"

Invoke-Scenario `
    "Additional: Scheduled publication" `
    "scripts/test-publication.ts"

$results["P0-1: Payment callback reconciliation"] = "PARTIAL"
$results["P0-4: Bulk worker crash recovery"] = "MANUAL"

Write-Host "`n========== SCENARIO REPORT =========="

foreach ($name in $results.Keys) {
    $status = $results[$name]

    $color = switch ($status) {
        "PASS" { "Green" }
        "FAIL" { "Red" }
        default { "Yellow" }
    }

    Write-Host "$status - $name" -ForegroundColor $color
}

$report = [ordered]@{
    generatedAt = (Get-Date).ToString("o")
    results = $results
}

New-Item -ItemType Directory `
    -Path generated/reports `
    -Force | Out-Null

$report |
    ConvertTo-Json -Depth 5 |
    Set-Content generated/reports/scenario-report.json

Write-Host "`nReport saved to generated/reports/scenario-report.json"

if (@($results.Values | Where-Object {
    $_ -ne "PASS"
}).Count -gt 0) {
    exit 1
}

exit 0
