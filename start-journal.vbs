Dim fso, shell, appDir, ps1, hostExe

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

appDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = appDir & "\start-journal-tray.ps1"

hostExe = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"
If Not fso.FileExists(hostExe) Then
  hostExe = "powershell.exe"
End If

If Not fso.FileExists(ps1) Then
  MsgBox "File not found:" & vbCrLf & ps1, vbCritical, "Trader Journal"
  WScript.Quit 1
End If

shell.Run """" & hostExe & """ -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """", 0, False
