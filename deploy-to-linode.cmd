@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-to-linode.ps1"
pause