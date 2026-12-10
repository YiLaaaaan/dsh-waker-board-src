' DSH Waker exporter - hidden launcher
' Called by scheduled task DSH-WakerExporter via wscript.exe.
' Purpose: give cmd/node their own hidden console, so closing a parent console
' does not kill them (observed as 0xC000013A STATUS_CONTROL_C_EXIT on 2026-12-10).
' Single instance: quit if an exporter-daemon.js process already exists.
On Error Resume Next
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)

Set svc = GetObject("winmgmts:\\.\root\cimv2")
If Err.Number = 0 Then
    Set procs = svc.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='node.exe' AND CommandLine LIKE '%exporter-daemon%'")
    If Err.Number = 0 Then
        If procs.Count > 0 Then WScript.Quit 0
    End If
    Err.Clear
End If

Set sh = CreateObject("WScript.Shell")
sh.Run "cmd /c """ & dir & "\run-daemon.cmd""", 0, False
