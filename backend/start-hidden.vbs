' DSH 派单看板 · 导出器隐藏启动器
' 让 node 独占隐藏控制台，父控制台关闭时不连带杀死
' 单实例：已有 exporter-daemon.js 在跑就直接退出
On Error Resume Next
Set svc = GetObject("winmgmts:\\.\root\cimv2")
If Err.Number = 0 Then
    Set procs = svc.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='node.exe' AND CommandLine LIKE '%exporter-daemon%'")
    If Err.Number = 0 Then
        If procs.Count > 0 Then WScript.Quit 0
    End If
    Err.Clear
End If
Set sh = CreateObject("WScript.Shell")
sh.Run "cmd /c E:\dsh_space\waker-status\run-daemon.cmd", 0, False
