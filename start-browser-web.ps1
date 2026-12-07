param([Parameter(Mandatory)][string]$NodePath)

$ErrorActionPreference = 'Stop'
Remove-Item Env:GAMENET_TAILSCALE_OWNER -ErrorAction SilentlyContinue
$env:GAMENET_AUTH_HASH = (Get-Content -LiteralPath (Join-Path $env:LOCALAPPDATA 'GameNetWeb/auth.sha256') -Raw).Trim()
if ($env:GAMENET_AUTH_HASH -notmatch '\A[a-fA-F0-9]{64}\z') { throw 'Web credential is missing or invalid.' }
$env:PORT = '8788'
& $NodePath (Join-Path $PSScriptRoot 'serve-private.cjs')
exit $LASTEXITCODE
