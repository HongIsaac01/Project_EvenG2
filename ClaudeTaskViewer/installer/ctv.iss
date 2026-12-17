; Windows installer for the PC server. Built by .github/workflows/release-app.yml:
;   node server/build-app.mjs  ->  release\app\  (+ release\app\node\ = private Node, used only for Cloudflare deploy)
;   iscc /DAppVersion=x.y.z installer\ctv.iss  ->  release\VoiceDeck-Setup-x.y.z.exe
; Per-user install: no admin prompt, no PATH change. Settings stay in %APPDATA%\VoiceDeck.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6F0C8E52-3B7A-4C0E-9C55-2D7A41C3E901}
AppName=VoiceDeck
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\VoiceDeck
DefaultGroupName=VoiceDeck
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
OutputDir=..\release
OutputBaseFilename=VoiceDeck-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "autostart"; Description: "Windows 시작 시 자동 실행"
Name: "desktop"; Description: "바탕화면에 VoiceDeck 아이콘 만들기"
Name: "voice"; Description: "음성 입력(Whisper) 설치 — Python과 모델 약 1.6GB를 받아요"; Flags: unchecked

[Files]
Source: "..\release\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
; One program: the management window (start/stop, QR, devices, setup, uninstall).
Name: "{group}\VoiceDeck"; Filename: "{app}\ctv.exe"; Parameters: "app"; Flags: runminimized
Name: "{autodesktop}\VoiceDeck"; Filename: "{app}\ctv.exe"; Parameters: "app"; Flags: runminimized; Tasks: desktop
Name: "{userstartup}\VoiceDeck"; Filename: "{app}\ctv.exe"; Parameters: "start --no-qr"; Flags: runminimized; Tasks: autostart

[Run]
; Setup runs inside the installer, in order, each waiting for the last: Claude Code install + login first,
; then Cloudflare, then (optional) voice. The server starts only at the end, so no Claude window opens before login.
Filename: "{cmd}"; Parameters: "/c """"{app}\ctv.exe"" claude-setup || pause"""; StatusMsg: "1/3 Claude Code 설치·로그인 (검은 창의 안내를 따라 주세요)"; Flags: waituntilterminated
Filename: "{cmd}"; Parameters: "/c """"{app}\ctv.exe"" deploy || pause"""; StatusMsg: "2/3 Cloudflare 연결 (검은 창의 안내를 따라 주세요)"; Flags: waituntilterminated
Filename: "{app}\ctv.exe"; Parameters: "stt-setup"; StatusMsg: "3/3 음성 입력 설치 (10~30분)"; Flags: waituntilterminated; Tasks: voice
Filename: "{cmd}"; Parameters: "/c """"{app}\ctv.exe"" start --no-qr && ""{app}\ctv.exe"" app || pause"""; Description: "VoiceDeck 시작 (창이 열려요)"; Flags: postinstall nowait runminimized

[UninstallRun]
Filename: "{app}\ctv.exe"; Parameters: "stop"; Flags: runhidden waituntilterminated; RunOnceId: "stop"
Filename: "{app}\ctv.exe"; Parameters: "hooks --remove"; Flags: runhidden waituntilterminated; RunOnceId: "hooks"
; The management window server may still hold ctv.exe open.
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM ctv.exe"; Flags: runhidden waituntilterminated; RunOnceId: "kill"


[Code]
// Settings, registered devices, Whisper venv/model (%APPDATA%\VoiceDeck), after [UninstallRun] stopped the servers.
// Kept when the management window's "program only" removal passes /KEEPDATA=1.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and (ExpandConstant('{param:KEEPDATA|0}') <> '1') then
    DelTree(ExpandConstant('{userappdata}\VoiceDeck'), True, True, True);
end;

// Upgrade: stop the running relay first, or its ctv.exe stays locked and can't be replaced.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  if FileExists(ExpandConstant('{app}\ctv.exe')) then
  begin
    Exec(ExpandConstant('{app}\ctv.exe'), 'stop', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM ctv.exe', '', SW_HIDE, ewWaitUntilTerminated, Code); // management window
  end;
  Result := '';
end;

// Cloudflare setup page (before install): the relay needs a free Cloudflare account with a workers.dev subdomain.
procedure OpenSignup(Sender: TObject);
var Code: Integer;
begin
  ShellExec('open', 'https://dash.cloudflare.com/sign-up', '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

procedure OpenWorkers(Sender: TObject);
var Code: Integer;
begin
  ShellExec('open', 'https://dash.cloudflare.com/?to=/:account/workers-and-pages/create', '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

procedure InitializeWizard;
var Page: TWizardPage; Info: TNewStaticText; B1, B2: TNewButton;
begin
  Page := CreateCustomPage(wpWelcome, 'Cloudflare 준비 (처음 한 번, 약 3분)',
    '휴대폰과 PC를 이어 주는 중계 서버를 내 Cloudflare 계정(무료)에 올립니다. 아래를 끝낸 뒤 [다음]을 누르세요.');
  Info := TNewStaticText.Create(Page);
  Info.Parent := Page.Surface;
  Info.AutoSize := False;
  Info.WordWrap := True;
  Info.Width := Page.SurfaceWidth;
  Info.Height := ScaleY(165);
  Info.Caption :=
    '1. [Cloudflare 가입] 버튼으로 가입하고, 메일의 인증 링크를 누르세요. 결제 수단은 필요 없어요.' + #13#10#13#10 +
    '2. [Worker 만들기] 버튼 → Hello World 템플릿 → Deploy를 누르세요.' + #13#10 +
    '   처음이면 workers.dev 하위 도메인(원하는 영문 이름)을 정하라고 나와요.' + #13#10 +
    '   배포한 Hello World는 나중에 지워도 돼요.' + #13#10#13#10 +
    '3. 이미 계정과 하위 도메인이 있으면 바로 [다음]을 누르세요.' + #13#10 +
    '   설치 중에 검은 창에서 Claude 로그인(Pro/Max 계정) → Cloudflare 로그인 순서로 안내가 나와요.';
  B1 := TNewButton.Create(Page);
  B1.Parent := Page.Surface;
  B1.Caption := 'Cloudflare 가입';
  B1.Top := Info.Top + Info.Height + ScaleY(8);
  B1.Width := ScaleX(140);
  B1.Height := ScaleY(26);
  B1.OnClick := @OpenSignup;
  B2 := TNewButton.Create(Page);
  B2.Parent := Page.Surface;
  B2.Caption := 'Worker 만들기';
  B2.Top := B1.Top;
  B2.Left := B1.Left + B1.Width + ScaleX(10);
  B2.Width := ScaleX(140);
  B2.Height := ScaleY(26);
  B2.OnClick := @OpenWorkers;
end;
