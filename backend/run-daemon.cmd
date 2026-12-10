@echo off
rem DSH Waker 导出器常驻入口（计划任务 DSH-WakerExporter 登录触发；watchdog 拉起时也调用本文件）
rem 执行者：由 Windows 计划任务调用（B 机 DSH 部署）
setlocal
cd /d "%~dp0"
node exporter-daemon.js >> daemon.out 2>&1
