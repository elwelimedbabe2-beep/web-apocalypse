@echo off
rem Double-click to play WEB APOCALYPSE on Windows.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 pause
