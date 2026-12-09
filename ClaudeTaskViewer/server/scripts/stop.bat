@echo off
rem Stop relay + STT. Windows.
setlocal
if "%PORT%"=="" set PORT=8788
set FOUND=
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":%PORT% .*LISTENING"') do (
  taskkill /PID %%p /F >nul 2>nul && set FOUND=1
)
if defined FOUND (echo Relay stopped.) else (echo Relay was not running.)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":8789 .*LISTENING"') do (
  taskkill /PID %%p /F >nul 2>nul && echo STT stopped.
)
endlocal
pause
