@echo off
rem DSH Waker exporter entry point.
rem Started by scheduled task DSH-WakerExporter -> wscript.exe start-hidden.vbs -> this file.
rem Do NOT launch it with cmd directly: node would share the task console and be
rem killed with 0xC000013A (STATUS_CONTROL_C_EXIT) when that console closes.
rem Other note: watchdog.cmd may also call this file.
setlocal
cd /d "%~dp0"
node exporter-daemon.js >> daemon.out 2>&1
