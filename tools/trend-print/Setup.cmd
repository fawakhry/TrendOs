@echo off
cd /d "%~dp0"
echo Trend Print 0.4.2
for %%F in (bridge\device.cjs bridge\analyze.cjs bridge\host.cjs extension\manifest.json extension\caption.js) do if not exist "%%F" (
 echo S00 - Extract the whole ZIP before running Setup.cmd.
 pause
 exit /b 1
)
where node.exe >nul 2>nul
if errorlevel 1 (
 echo S01 - Install Node.js LTS 22 or newer from https://nodejs.org/ then run Setup.cmd again.
 pause
 exit /b 1
)
node --version
node bridge\device.cjs
pause
