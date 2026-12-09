@echo off
rem Run start.bat automatically at every Windows login (Startup folder). Also for WSL users.
rem Usage: scripts\autostart.bat [install|uninstall]
setlocal
set "LINK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\VoiceDeck.cmd"
rem Older versions used a scheduled task; remove it so only one autostart exists.
schtasks /delete /tn VoiceDeck /f >nul 2>nul
if /I "%~1"=="uninstall" (
  del "%LINK%" 2>nul
  echo Autostart removed.
  pause
  exit /b
)
if /I "%~1"=="--refresh" (call :write & exit /b)
call :write || (echo [X] Could not write "%LINK%". & pause & exit /b 1)
echo Autostart installed: relay starts at every login.
echo   %LINK%
echo Remove with: scripts\autostart.bat uninstall
call "%~dp0start.bat"
exit /b

:write
rem Points at THIS folder. start.bat rewrites it, so moving to a new version folder keeps it current.
(
  echo @echo off
  echo rem VoiceDeck autostart. Remove: scripts\autostart.bat uninstall
  echo start "CTV start" /min cmd /c ""%~dp0start.bat" --no-qr"
) > "%LINK%"
exit /b
