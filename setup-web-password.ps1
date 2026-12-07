$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Game Net - Dat mat khau'
Write-Host 'Ten dang nhap web: gamenet'
Write-Host 'Cac ky tu mat khau se duoc an khi nhap.'
do {
    $secure = Read-Host 'Nhap mat khau moi (it nhat 16 ky tu)' -AsSecureString
    if ($secure.Length -lt 16) {
        $secure.Dispose()
        Write-Host 'Mat khau qua ngan. Hay thu lai.'
        $secure = $null
    }
} until ($null -ne $secure)
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("gamenet:$password"))
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("Basic $encoded"))).Replace('-', '')
    } finally { $sha.Dispose() }
    $folder = Join-Path $env:LOCALAPPDATA 'GameNetWeb'
    New-Item -Path $folder -ItemType Directory -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $folder 'auth.sha256'), $hash)
    Write-Host 'Da luu. Ten dang nhap: gamenet.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $secure.Dispose()
}
