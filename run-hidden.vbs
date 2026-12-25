Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
projectDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = projectDir
logPath = fso.BuildPath(projectDir, "server.log")
If fso.FileExists(logPath) Then
  If fso.GetFile(logPath).Size > 5 * 1024 * 1024 Then
    On Error Resume Next
    oldPath = fso.BuildPath(projectDir, "server.old.log")
    If fso.FileExists(oldPath) Then fso.DeleteFile oldPath, True
    fso.MoveFile logPath, oldPath
    On Error GoTo 0
  End If
End If
WshShell.Run "cmd /c node dist/server.js >> server.log 2>&1", 0, False
