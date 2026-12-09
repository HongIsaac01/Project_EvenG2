@echo off
rem Runs the local STT service (started automatically by scripts\start.bat when CTV_STT=1).
setlocal
pushd "%~dp0" || exit /b 1
rem Packaged app: venv and settings live in the user folder (set by ctv).
if "%CTV_VENV%"=="" set "CTV_VENV=.venv"
if "%CTV_HOME%"=="" (set "CTV_ENV=..\.env") else set "CTV_ENV=%CTV_HOME%\.env"
if not exist "%CTV_VENV%\Scripts\python.exe" (echo STT not installed. Run server\whisper\setup.bat & popd & exit /b 1)
rem pip-installed CUDA DLLs live inside the venv; put them on PATH for CTranslate2.
for /f "delims=" %%p in ('call "%CTV_VENV%\Scripts\python" -c "import os,glob,nvidia; print(';'.join(glob.glob(os.path.join(list(nvidia.__path__)[0],'*','bin'))))" 2^>nul') do set "PATH=%%p;%PATH%"
rem pythonw: no console window pops up; output still goes to whisper.log (inherited handles).
"%CTV_VENV%\Scripts\pythonw" stt_server.py
popd
