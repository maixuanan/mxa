$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$script:tokenFolder = Join-Path $env:LOCALAPPDATA 'GameNetWeb'
New-Item -Path $script:tokenFolder -ItemType Directory -Force | Out-Null
$form = New-Object Windows.Forms.Form
$form.Text = 'Game Net - Nhap ma ngrok'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = New-Object Drawing.Size(460, 145)
$form.TopMost = $true
$label = New-Object Windows.Forms.Label
$label.Text = 'Dan rieng ma ngrok moi vao o ben duoi (Ctrl+V).'
$label.SetBounds(15, 15, 425, 24)
$inputBox = New-Object Windows.Forms.TextBox
$inputBox.UseSystemPasswordChar = $true
$inputBox.SetBounds(15, 44, 425, 25)
$save = New-Object Windows.Forms.Button
$save.Text = 'Luu ma'
$save.SetBounds(345, 85, 95, 29)
$form.Controls.AddRange(@($label, $inputBox, $save))
$form.AcceptButton = $save
$save.DialogResult = [Windows.Forms.DialogResult]::OK
$form.Add_Shown({ $inputBox.Focus() })
while ($form.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
    $value = $inputBox.Text.Trim()
    if ($value -notmatch '\A[A-Za-z0-9_-]{20,}\z') {
        [void][Windows.Forms.MessageBox]::Show($form, 'Hay dan rieng ma, khong dan ca cau lenh.', 'Game Net')
        continue
    }
    try {
        $secret = ConvertTo-SecureString -String $value -AsPlainText -Force
        try {
            $destination = Join-Path $script:tokenFolder 'ngrok-token.dpapi'
            $encrypted = ConvertFrom-SecureString -SecureString $secret
            [IO.File]::WriteAllText($destination, $encrypted)
            if (!(Test-Path -LiteralPath $destination -PathType Leaf)) { throw 'Missing credential file.' }
        } finally { $secret.Dispose() }
        $inputBox.Clear()
        [void][Windows.Forms.MessageBox]::Show($form, 'Da luu ma ngrok.', 'Game Net')
        break
    } catch {
        $errorType = $_.Exception.GetBaseException().GetType().Name
        [void][Windows.Forms.MessageBox]::Show($form, "Khong luu duoc ma tren Windows ($errorType).", 'Game Net')
    }
}
$form.Dispose()
