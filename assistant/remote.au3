; A user action opens the remote client. Data entry happens in the chosen session.
#AutoIt3Wrapper_UseX64=n

If $CmdLine[0] <> 2 Then Exit 2
Switch $CmdLine[1]
    Case "training"
        If $CmdLine[2] <> "-" Then Exit 2
        If ShellExecute("http://127.0.0.1:8788/dao-tao") = 0 Then Exit 3
    Case "login"
        If Not StringRegExp($CmdLine[2], "\A[0-9]{7,12}\z") Then Exit 2
        Local $login = @ScriptDir & "\..\launcher\AnyDesk-Login.exe"
        If Not FileExists($login) Then Exit 3
        If ShellExecute($login, "gamenet-anydesk:" & $CmdLine[2]) = 0 Then Exit 3
    Case "anydesk"
        If Not StringRegExp($CmdLine[2], "\A[0-9]{7,12}\z") Then Exit 2
        If ShellExecute("anydesk:" & $CmdLine[2]) = 0 Then Exit 3
    Case "ultraviewer"
        If $CmdLine[2] <> "-" Then Exit 2
        Local $app = EnvGet("ProgramFiles(x86)") & "\UltraViewer\UltraViewer_Desktop.exe"
        If Not FileExists($app) Then $app = @ProgramFilesDir & "\UltraViewer\UltraViewer_Desktop.exe"
        If Not FileExists($app) Then Exit 3
        If ShellExecute($app) = 0 Then Exit 3
    Case Else
        Exit 2
EndSwitch
