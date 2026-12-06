$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "=== PARIKSHAHUB BOOTSTRAP ==="

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Environment file created"
}

function Set-MissingSecret {
    param([string]$Name)

    $content = Get-Content ".env" -Raw

    $pattern = "(?m)^" + $Name + "=.*$"

    $match = [regex]::Match($content, $pattern)

    if ($match.Success) {
        $value = ($match.Value -split "=",2)[1].Trim()

        if ($value.Length -ge 32) {
            return
        }
    }

    $bytes = New-Object byte[] 32

    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()

    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }

    $secret = -join (
        $bytes | ForEach-Object {
            $_.ToString("x2")
        }
    )

    if ($match.Success) {
        $content = [regex]::Replace(
            $content,
            $pattern,
            "$Name=$secret"
        )

        $content | Set-Content ".env" -Encoding ASCII
    } else {
        Add-Content ".env" "$Name=$secret"
    }

    Write-Host "Generated secret: $Name"
}

Set-MissingSecret "JWT_SECRET"
Set-MissingSecret "PAYMENT_CALLBACK_SECRET"
Set-MissingSecret "INTERNAL_API_SECRET"

docker compose `
    -f docker-compose.yml `
    -f compose.runtime.yml `
    config --quiet

if ($LASTEXITCODE -ne 0) {
    throw "Invalid Docker configuration"
}

docker compose `
    -f docker-compose.yml `
    -f compose.runtime.yml `
    up --build -d

if ($LASTEXITCODE -ne 0) {
    throw "Container startup failed"
}

Write-Host "=== CONTAINER STATUS ==="

docker compose `
    -f docker-compose.yml `
    -f compose.runtime.yml `
    ps -a

Write-Host "Candidate portal: http://localhost:5173"
Write-Host "Admin portal: http://localhost:5173/admin"
Write-Host "Scanning hub: http://localhost:5173/hub"
