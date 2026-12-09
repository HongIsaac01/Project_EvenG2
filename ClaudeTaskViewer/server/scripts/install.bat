@echo off
rem One-time setup. Windows (also for WSL users - run it from Windows).
rem Installs Node.js LTS with winget if missing, server packages and tokens, then deploys your
rem cloud relay (Cloudflare Worker, free plan) to your own Cloudflare account.
rem Usage: scripts\install.bat
setlocal
pushd "%~dp0.." || exit /b 1

echo == 1/3 Node.js
where node >nul 2>nul && (
  node -e "process.exit(+process.versions.node.split('.')[0] < 22)" && goto node_ok
)
where winget >nul 2>nul || (
  echo winget not found. Install Node.js 22+ from https://nodejs.org/en/download and re-run.
  goto fail
)
winget install --source winget -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
rem winget can return non-zero even after a successful install; the node check below decides.
call :refresh_path
:node_ok
node -v || (echo Node.js not found after install. Open a new terminal and re-run. & goto fail)

rem PowerShell blocks npm.ps1 by default ("cannot be loaded"); allow local scripts for this user only.
powershell -NoProfile -Command "if ((Get-ExecutionPolicy) -in 'Restricted','AllSigned','Undefined') { Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force; 'ok: PowerShell can run npm (CurrentUser RemoteSigned)' }" 2>nul

echo == 2/3 server packages + tokens
call npm install --omit=dev --no-audit --no-fund || goto fail
node relay\token.mjs
node relay\hooks-install.mjs || goto fail

echo == 3/3 cloud relay on your Cloudflare account (a browser window opens once to log in)
node worker\deploy.mjs || goto fail

echo.
set "VOICE="
set /p VOICE="Install voice input too? (about 2-4 GB, 5-20 min) [y/N] > "
if /i "%VOICE%"=="y" call "%~dp0..\whisper\setup.bat"

echo.
echo Setup done. Next:
echo   1. Start everything:     scripts\start.bat          (prints the pairing QR)
echo   2. Start at every login: scripts\autostart.bat install   (optional)
echo   3. Voice input later:    whisper\setup.bat          (optional)
echo   4. Build the plugin: in ClaudeTaskViewer run  npm run pack.
popd
pause
exit /b 0

:fail
echo.
echo [X] Setup stopped. Read the message above, fix it, and run this file again.
popd
pause
exit /b 1

:refresh_path
rem winget updates PATH in the registry only; reload it into this window.
for /f "delims=" %%p in ('powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"') do set "PATH=%%p"
exit /b 0
