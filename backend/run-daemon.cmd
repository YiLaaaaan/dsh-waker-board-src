@echo off
rem DSH 派单看板 · B 机导出器守护进程
rem 崩溃后 30 秒自动重启；停止方法：删除启动项里的 DSH-WakerExporter.vbs 并结束 node 进程
cd /d E:\dsh_space\waker-status
:loop
"C:\Users\14773\AppData\Local\Programs\nodejs\node.exe" "E:\dsh_space\waker-status\exporter-daemon.js"
timeout /t 30 /nobreak >nul
goto loop
