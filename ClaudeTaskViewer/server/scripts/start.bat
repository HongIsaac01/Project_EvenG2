@echo off
rem Start relay (background, minimized), then print the pairing QR. Windows.
rem Usage: scripts\start.bat [--no-qr]    Requires Node.js 22+ on Windows. WSL users: run this from Windows.
setlocal
pushd "%~dp0.." || exit /b 1
if "%PORT%"=="" set PORT=8788

rem Explorer keeps the PATH from login, so a freshly installed Node is invisible here: reload it.
where node >nul 2>nul || for /f "delims=" %%p in ('powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"') do set "PATH=%%p;%ProgramFiles%\nodejs"
where node >nul 2>nul || (echo Node.js not found. Run scripts\install.bat first. & goto fail)
if not exist node_modules call npm install --omit=dev --no-audit --no-fund
if not exist .env node relay\token.mjs >nul
node relay\hooks-install.mjs --if-missing

rem Autostart installed from another (older) folder: point it here.
set "CTV_LINK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\VoiceDeck.cmd"
if exist "%CTV_LINK%" findstr /C:"%~dp0start.bat" "%CTV_LINK%" >nul || (if exist "%CTV_LINK%" call "%~dp0autostart.bat" --refresh)

netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if %errorlevel%==0 (
  echo Relay already running on port %PORT%.
) else (
  start "CTV relay" /min cmd /c "node relay\server.mjs >> relay.log 2>&1"
  timeout /t 3 /nobreak >nul
  netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul || (
    echo Relay did not start. Last lines of relay.log:
    powershell -NoProfile -Command "Get-Content relay.log -Tail 15"
    goto fail
  )
  echo Relay started, log: relay.log
)

rem Optional speech-to-text add-on (installed by whisper\setup.bat, which sets CTV_STT=1).
findstr /B /C:"CTV_STT=1" .env >nul 2>nul && (
  netstat -ano | findstr /R /C:":8789 .*LISTENING" >nul && (echo STT already running.) || (
    start "CTV stt" /min cmd /c "whisper\run.bat >> whisper.log 2>&1"
    echo STT starting ^(model load can take a minute^), log: whisper.log
  )
)


if /I "%~1"=="--no-qr" (popd & exit /b 0)
node relay\qr.mjs
echo.
echo The relay keeps running in the background (minimized "CTV relay" window). Stop: scripts\stop.bat
popd
pause
exit /b 0

:fail
echo.
echo [X] Start failed. Read the message above.
popd
pause
exit /b 1
