@echo off
rem DSH 派单看板 · B 机导出器守护进程（循环入口，每 30 秒一轮）
rem 退出码 3=已有实例运行：直接退出不重试；其余情况 30 秒后重启
cd /d E:\dsh_space\waker-status
:loop
"C:\Users\14773\AppData\Local\Programs\nodejs\node.exe" "E:\dsh_space\waker-status\exporter-daemon.js"
if %ERRORLEVEL% EQU 3 exit /b 0
timeout /t 30 /nobreak >nul
goto loop
