$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:npm_config_cache=Join-Path $PSScriptRoot '.tools\npm'
$env:TEMP=Join-Path $PSScriptRoot '.tools'
$env:TMP=$env:TEMP
New-Item -Type Directory -Force -Path $env:TEMP | Out-Null
npm.cmd ci --no-fund --no-audit
if ($LASTEXITCODE) { throw 'npm ci failed' }
node setup.mjs
if ($LASTEXITCODE) { throw 'Runtime setup failed' }
& .\build.ps1

