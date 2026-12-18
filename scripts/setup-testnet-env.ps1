# Creates server\.env for Elysium testnet and, if it has none, a fresh operator key.
# The key is written straight into server\.env and never printed. Only the address is shown.
#
#   .\scripts\setup-testnet-env.ps1
#
# The operator is a hot wallet: it pays gas, creates matches, posts scores and funds prize pools
# from the vault. It never holds player stakes. Keep only gas money on it.
$ErrorActionPreference = "Stop"
if (-not (Get-Command cast -ErrorAction SilentlyContinue)) {
  $foundry = Join-Path $env:USERPROFILE ".foundry\bin"
  if (-not (Test-Path (Join-Path $foundry "cast.exe"))) { throw "Foundry not found. Install it or add it to PATH." }
  $env:PATH = "$foundry;$env:PATH"
}
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root "server\.env"
$example = Join-Path $root "server\.env.testnet.example"

if (-not (Test-Path $envFile)) {
  Copy-Item $example $envFile
  Write-Host "Created server\.env from .env.testnet.example"
}

$lines = Get-Content $envFile
$keyLine = $lines | Where-Object { $_ -match '^OPERATOR_PRIVATE_KEY=' } | Select-Object -First 1
$key = ""
if ($keyLine) { $key = ($keyLine -replace '^OPERATOR_PRIVATE_KEY=', '').Trim() }

if (-not $key) {
  $wallet = (& cast wallet new --json | ConvertFrom-Json)[0]
  $key = $wallet.private_key
  if ($keyLine) {
    $lines = $lines | ForEach-Object { if ($_ -match '^OPERATOR_PRIVATE_KEY=') { "OPERATOR_PRIVATE_KEY=$key" } else { $_ } }
  } else {
    $lines += "OPERATOR_PRIVATE_KEY=$key"
  }
  # No BOM: Node's env loader would read it as part of the first key.
  [System.IO.File]::WriteAllLines($envFile, $lines, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Generated a new operator key and saved it in server\.env"
}

$address = (& cast wallet address --private-key $key).Trim()
Write-Host ""
Write-Host "Operator address: $address"
Write-Host "1. Send it a little testnet HYPE for gas."
Write-Host "2. Deploy with:  .\scripts\deploy-testnet.ps1 -Account <keystore> -Scorer $address"
Write-Host "3. Put your bot token in server\.env (TELEGRAM_BOT_TOKEN) and your Telegram id in ADMIN_TG_IDS."
