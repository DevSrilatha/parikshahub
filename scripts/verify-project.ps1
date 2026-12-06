$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

$results = [ordered]@{}

function Invoke-Check {
    param(
        [string]$Name,
        [scriptblock]$Action
    )

    Write-Host "`n=== $Name ===" -ForegroundColor Cyan

    try {
        $global:LASTEXITCODE = 0

        & $Action

        if ($LASTEXITCODE -ne 0) {
            throw "Exit code: $LASTEXITCODE"
        }

        $results[$Name] = "PASS"
    } catch {
        $results[$Name] = "FAIL"
        Write-Host $_.Exception.Message -ForegroundColor Red
    }
}

Invoke-Check "Docker infrastructure" {
    docker compose up -d --wait
}

Invoke-Check "Infrastructure connectivity" {
    foreach ($port in @(5432,5672,6379,9000)) {
        if (-not (Test-NetConnection 127.0.0.1 `
            -Port $port -InformationLevel Quiet)) {
            throw "Port $port unavailable"
        }
    }
}

Invoke-Check "TypeScript compilation" {
    npm run build
}

Invoke-Check "Lint verification" {
    npm run lint
}

Invoke-Check "Automated tests" {
    npm test
}

Invoke-Check "Frontend production build" {
    npm run build -w apps/web
}

Invoke-Check "900000 candidate allocation benchmark" {
    npx tsx scripts/benchmark-allocation.ts
}

Write-Host "`n========== FINAL REPORT =========="

foreach ($name in $results.Keys) {
    $status = $results[$name]
    $color = if ($status -eq "PASS") { "Green" } else { "Red" }

    Write-Host "$status - $name" -ForegroundColor $color
}

$passed = @(
    $results.Values | Where-Object { $_ -eq "PASS" }
).Count

Write-Host "`nPassed: $passed / $($results.Count)"

if ($passed -ne $results.Count) {
    exit 1
}

exit 0
