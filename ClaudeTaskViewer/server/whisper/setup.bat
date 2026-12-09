@echo off
rem Optional add-on: installs local speech-to-text (Whisper large-v3-turbo). Windows (also for WSL users).
rem Creates server\whisper\.venv, installs faster-whisper, adds CUDA libs if an NVIDIA GPU is present,
rem downloads the model (~1.6 GB) once, then enables STT in server\.env.
setlocal
rem Saved as CP949 + CRLF on purpose (see .gitattributes): cmd parses batch files in the console code page;
rem UTF-8 Korean garbles lines even with chcp 65001. Edit with an editor set to EUC-KR/CP949.
echo ============================================
echo  음성 입력(Whisper) 설치 - 총 4단계, 10~30분
echo  중간에 화면이 한참 멈춰 보여도 진행 중이에요. 창을 닫지 마세요.
echo ============================================
echo.
pushd "%~dp0" || exit /b 1
rem Packaged app: venv and settings live in the user folder (set by ctv).
if "%CTV_VENV%"=="" set "CTV_VENV=.venv"
if "%CTV_HOME%"=="" (set "CTV_ENV=..\.env") else set "CTV_ENV=%CTV_HOME%\.env"
echo == [1/4] Python 확인 중...
call :find_py && goto py_ok
echo Python이 없어요. Python 3.12 설치 중... (1~3분)
where winget >nul 2>nul || (echo [오류] winget이 없어요. https://www.python.org/downloads/ 에서 Python 3.9 이상을 설치한 뒤 다시 실행하세요. & goto fail)
winget install --source winget -e --id Python.Python.3.12 --scope user --accept-source-agreements --accept-package-agreements
rem winget updates PATH in the registry only; reload it into this window.
for /f "delims=" %%p in ('powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"') do set "PATH=%%p"
call :find_py || (echo [오류] 설치 후에도 Python을 찾지 못했어요. 창을 닫고 '음성 입력 설치'를 다시 실행하세요. & goto fail)
:py_ok
echo 확인 완료: %PY%
echo.
echo == [2/4] 음성 인식 패키지 설치 중... (3~10분)
echo    가상환경 만드는 중...
if not exist "%CTV_VENV%\Scripts\python.exe" %PY% -m venv "%CTV_VENV%" || goto fail
echo    pip 업데이트 중...
"%CTV_VENV%\Scripts\python" -m pip install -q --upgrade pip
echo    패키지 내려받는 중... (아래에 진행률이 표시돼요)
"%CTV_VENV%\Scripts\pip" install --progress-bar on -r requirements.txt || goto fail
echo.
echo == [3/4] 그래픽카드(GPU) 확인 중...
where nvidia-smi >nul 2>nul && (
  echo NVIDIA GPU 발견: 빠른 처리를 위해 CUDA 라이브러리 설치 중...
  echo 1~2GB 다운로드라 5~20분 걸릴 수 있어요. 창을 닫지 마세요.
  "%CTV_VENV%\Scripts\pip" install --progress-bar on nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*"
) || echo NVIDIA GPU 없음: CPU로 실행해요 ^(조금 느려요^).
echo.
echo == [4/4] 음성 인식 모델 내려받는 중... (약 1.6GB, 처음 한 번만, 5~15분)
echo    진행률이 안 보여도 받는 중이에요. 창을 닫지 마세요.
"%CTV_VENV%\Scripts\python" fetch_model.py || goto fail
powershell -NoProfile -Command "$f=$env:CTV_ENV; $l=@(if (Test-Path $f) { Get-Content $f | Where-Object { $_ -notmatch '^CTV_STT=' } }); Set-Content $f ($l + 'CTV_STT=1')"
echo.
echo [완료] 음성 입력 설치가 끝났어요. 시작 메뉴에서 'VoiceDeck 중지' 후 'VoiceDeck 시작'을 눌러 주세요.
popd
pause
exit /b 0

:fail
echo.
echo [오류] 설치가 멈췄어요 (오류 코드 %errorlevel%). 바로 위의 메시지가 원인이에요.
echo 해결한 뒤 시작 메뉴의 '음성 입력 설치'를 다시 실행하세요.
popd
pause
exit /b 1

:find_py
rem The "python" Store alias exists but fails, so test that it actually runs 3.9+.
set PY=py -3
%PY% -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul && exit /b 0
set PY=python
%PY% -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul && exit /b 0
exit /b 1
