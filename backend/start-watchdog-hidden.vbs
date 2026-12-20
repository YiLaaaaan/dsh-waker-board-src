' Hidden launcher for DSH-WakerExporter-Watchdog scheduled task.
' Runs watchdog.cmd in a hidden console window (previous cmd /c action flashed a
' Windows Terminal window every 5 minutes in the interactive session).
On Error Resume Next
Set sh = CreateObject("WScript.Shell")
sh.Run "cmd /c E:\dsh_space\waker-status\watchdog.cmd", 0, False
