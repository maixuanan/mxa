param(
    [Parameter(Mandatory)][string]$NodePath,
    [Parameter(Mandatory)][string]$OwnerLogin
)

$ErrorActionPreference = 'Stop'
$env:GAMENET_TAILSCALE_OWNER = $OwnerLogin
$env:PORT = '8787'
& $NodePath (Join-Path $PSScriptRoot 'serve-private.cjs')
exit $LASTEXITCODE
