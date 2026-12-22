@echo off
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
 echo Install Node.js LTS 22 or newer from https://nodejs.org/ then run Setup.cmd again.
 pause
 exit /b 1
)
node bridge\device.cjs
pause
