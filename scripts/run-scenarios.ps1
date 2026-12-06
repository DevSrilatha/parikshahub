$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..")

npm run test:scenarios -- @args

exit $LASTEXITCODE
