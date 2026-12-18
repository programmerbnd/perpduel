# Retain the old parameter interface so existing callers stop before reading a keystore.
param(
  [Parameter(Mandatory = $true)][string]$Account,
  [Parameter(Mandatory = $true)][string]$Scorer,
  [string]$Guardian = "",
  [string]$Treasury = "",
  [string]$Usdc = "",
  [int]$FeeBps = 250,
  [int]$PrizeShareBps = 6000,
  [int]$Liveness = 120,
  [switch]$DryRun
)
throw 'Retired Arena deployment. The legacy contracts require player funds. See PROJECT_STATUS.md.'
