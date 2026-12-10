@echo off
rem 看门狗入口（计划任务 DSH-WakerExporter-Watchdog 每 5 分钟一次性触发）
rem 执行者：由 Windows 计划任务调用（B 机 DSH 部署）
setlocal
cd /d "%~dp0"
node watchdog.js >> watchdog.out 2>&1
