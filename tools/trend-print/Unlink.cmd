@echo off
echo Disconnect only the Trend Print native host for this Windows account?
choice /c YN
if errorlevel 2 exit /b
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.trendmall.print" /f
pause
