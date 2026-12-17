# VoiceDeck for Claude Code

**Even G2 안경에서 말로 Claude Code를 제어하는** Even Hub 플러그인입니다. PC의 Claude Code 작업을 안경과 휴대폰에서 실시간으로 보고, 음성으로 지시하고, 허용 요청에 답합니다.

```
[PC: Claude Code] → [PC: VoiceDeck] ⇄ [내 Cloudflare Worker] ⇄ [휴대폰: Even 앱] → [안경]
```

## 준비물

- Claude 유료 계정 (Pro / Max / Team / Enterprise). Claude Code는 설치 프로그램이 자동으로 설치합니다.
- Cloudflare 무료 계정. 설치 중 안내 화면에서 가입할 수 있습니다.
- PC 설치파일: [Releases](https://github.com/HongIsaac01/Project_EvenG2/releases)에서 Windows `VoiceDeck-Setup-<버전>.exe` / Linux `voicedeck_<버전>_amd64.deb`

## 설치

### 1. PC (Windows)

1. `VoiceDeck-Setup-<버전>.exe`를 실행하세요. 관리자 권한은 필요 없습니다.
   - "Windows의 PC 보호" 경고가 나오면 **추가 정보 → 실행**.
2. **Cloudflare 준비** 화면에서 안내대로 하세요. 이미 계정과 workers.dev 하위 도메인이 있으면 바로 **다음**.
   - **[Cloudflare 가입]** → 가입, 메일 인증 (결제 수단 불필요)
   - **[Worker 만들기]** → Hello World 템플릿 → Deploy (처음이면 하위 도메인 이름을 정하라고 나옵니다)
3. 옵션을 고르세요: **바탕화면 아이콘**, **Windows 시작 시 자동 실행**(기본 켜짐), **음성 입력 설치**(선택, 약 1.6GB).
4. 설치 도중 검은 창이 차례로 열려 한국어로 안내합니다. 끝나야 다음 단계로 넘어갑니다.
   1. Claude Code가 없으면 자동 설치(PATH 등록 포함) → 처음이면 Claude 로그인 (창의 안내대로, 끝나면 `/exit`)
   2. 중계 서버 이름 (Enter = `voicedeck`) → Cloudflare 로그인 후 **Allow** → 자동 배포
   3. (골랐다면) 음성 입력 설치
5. 마지막 화면에서 **VoiceDeck 시작**을 켠 채로 **마침** → **VoiceDeck 창**이 열립니다. 창의 **QR 보기**로 휴대폰을 연결하세요.

### 1. PC (Linux: Ubuntu / Debian)

```bash
sudo apt install ./voicedeck_<버전>_amd64.deb
ctv claude-setup   # Claude Code 설치 + 로그인 (sudo 없이)
ctv deploy         # Cloudflare 연결 (위 Cloudflare 준비가 먼저 필요)
ctv start          # 서버 시작 + 페어링 QR
```
이후에는 앱 메뉴의 **VoiceDeck**(또는 `ctv app`)으로 관리합니다. 창에 Chrome 또는 Chromium이 필요합니다.

### 2. 플러그인

휴대폰 Even 앱 → **Even Hub**에서 **VoiceDeck**을 검색해 **설치**하세요. 이후 안경 메뉴에서 바로 실행됩니다.

### 3. 연결

플러그인에서 **QR로 연결**을 누르고, PC의 VoiceDeck 창에서 **QR 보기**로 띄운 QR을 찍으세요. 다음부터는 자동으로 연결됩니다.
- QR은 **10분 안에 한 번만** 쓸 수 있습니다. 만료되면 **QR 보기**를 다시 누르세요.

### 4. (선택) claude.ai/code에서도 보기

Claude 로그인 단계에서 `/config` → **Enable Remote Control for all sessions**를 켜면, 이 앱이 연 대화가 [claude.ai/code](https://claude.ai/code)와 Claude 앱에도 남습니다. 나중에 하려면 cmd에서 `claude` 실행 후 같은 방법으로 켜세요.

## 쓰기

바탕화면 / 시작 메뉴(Linux: 앱 메뉴)의 **VoiceDeck**을 열면 관리 창이 뜹니다. 여기서 모두 할 수 있습니다:
**시작 · 중지 · QR 보기 · 등록 기기 삭제 · 음성 입력 설치 · Cloudflare 다시 연결 · Claude Code 설치/로그인 · 상태판 열기 · 제거**

- 창은 Chrome(없으면 Edge)으로 열리며, 주소창 없는 독립 창으로 보입니다. 창을 닫아도 서버는 계속 돌아갑니다.
- 자동 실행: Windows는 설치할 때 선택 / Linux `systemctl --user enable --now voicedeck`

- 휴대폰·안경에서 지시하려면 플러그인 첫 화면의 **휴대폰·안경 지시 허용**을 켜세요.
- 새 세션·지시는 PC에 Claude Code 창으로 열립니다. 휴대폰·안경에서 연 창은 휴대폰 **세션 종료** 또는 안경 오른쪽 더블탭으로 닫을 수 있습니다.
- 위험할 수 있는 도구(명령 실행 등)는 안경/휴대폰에서 허용해야 실행됩니다. 4분 안에 답이 없으면 거부됩니다.

### 안경 조작

| 화면 | 조작 | 동작 |
|---|---|---|
| 세션 목록 | 스와이프 / 탭 | 세션 이동 / 열기 (`+ New session` = 새 세션) |
| 세션 목록 | 더블탭 (양쪽) | 앱 종료 |
| 세션 화면 | 스와이프 (양쪽) | 대화 스크롤 (긴 답변도 한 줄씩) |
| 세션 화면 | 왼쪽 더블탭 | 세션 목록으로 (작업은 계속) |
| 세션 화면 | 오른쪽 탭 | 녹음 시작 → 다시 탭하면 전송 (더블탭 = 버리기) |
| 세션 화면 | 오른쪽 더블탭 | 작업 취소 (창 닫기) |
| 허용 요청 | 스와이프 → 탭 | `Allow` / `Deny` 고르고 확정 |

세션 아이콘: `○` 대기 · `▶` 작업 중 · `!` 응답 필요 · `■` 완료 · `·` 닫힘

### 상태판

연결 상태, 지난 대화 기록, **등록 기기**를 보는 웹 화면입니다. PC의 QR 화면에서 **이 브라우저를 등록하고 상태판 열기**를 누르세요 (30분 안에 한 번). 다른 기기는 상태판의 **+ 새 기기 추가**로 등록하고, 잃어버린 기기는 **등록 기기**에서 삭제하세요.

## 음성 입력 (선택)

말하면 **내 PC의 Whisper large-v3-turbo**가 글자로 바꿉니다. 음성은 PC에서만 처리되고 저장되지 않습니다.
- 설치: 설치할 때 골랐다면 끝. 나중에: VoiceDeck 창의 **음성 입력 설치** / Linux `ctv stt-setup`. 5~20분 걸리며, 끝나면 VoiceDeck을 껐다 켜세요.
- 쓰기: 플러그인의 **휴대폰·안경 지시 허용**과 **음성 입력**을 켜세요.

## Fusion 360 MCP 연결 (Fusion을 쓰는 경우)

Autodesk 공식 **Fusion MCP Server**를 Claude Code에 등록하면, 안경·휴대폰으로 Fusion 작업을 시킬 수 있습니다.

1. Fusion 360 → **Preferences → General → API** → **Fusion MCP Server (runs locally on this device)** 체크. 포트(기본 `27182`) 확인.
2. cmd에서 등록하세요 (포트가 다르면 숫자를 바꾸세요).
   ```
   claude mcp add --transport http autodesk-fusion --scope user http://127.0.0.1:27182/mcp
   ```
3. Fusion에서 문서를 열고, Claude Code에서 `/mcp` → `autodesk-fusion`이 **connected**면 끝.

- Fusion이 켜져 있을 때만 연결됩니다. Linux용 Fusion은 없어서 Windows에서만 쓸 수 있습니다.
- 제거: `claude mcp remove autodesk-fusion`

## 설정 · 관리

설정 파일: Windows `%APPDATA%\VoiceDeck\.env` · Linux `~/.config/voicedeck/.env` (줄을 추가하고 VoiceDeck을 껐다 켜세요)

| 키 | 기본값 | 설명 |
|---|---|---|
| `CTV_WORK_DIR` | `사용자폴더/claude-work` | 새 세션이 열리는 폴더 |
| `CTV_AUTO_CLAUDE` | `1` | 서버를 켤 때 Claude Code 창 자동으로 열기 (`0` = 끔) |
| `CTV_TABS` | `1` | 세션을 한 창의 탭으로 열기 (`0` = 세션마다 새 창) |
| `CTV_APPROVAL_TIMEOUT_S` | `240` | 허용 대기 시간(초) |
| `CTV_WHISPER_LANGUAGE` | 자동 감지 | 음성 언어. 예: `ko` |
| `CTV_WHISPER_DEVICE` | 자동 | `cuda` 또는 `cpu`로 강제 |

| 하고 싶은 것 | 방법 |
|---|---|
| Cloudflare 다시 연결 / 서버 이름 바꾸기 | VoiceDeck 창의 **Cloudflare 다시 연결** / `ctv deploy` (휴대폰은 새 QR로 다시 연결) |
| 모든 기기 등록 해제 (토큰 재발급) | cmd에서 `"%LOCALAPPDATA%\Programs\VoiceDeck\ctv.exe" token --rotate` / `ctv token --rotate` → 껐다 켜고 다시 등록 |
| 업데이트 | 새 버전 설치파일을 실행 (설정·등록 기기는 유지) |
| 제거 | VoiceDeck 창의 **제거** (또는 Windows 설정 → 앱). 서버(음성 포함) 중지, Claude Code 훅·설정 폴더(`%APPDATA%\VoiceDeck`) 삭제. Cloudflare Worker는 남으니 필요 없으면 대시보드에서 지우세요 / `sudo apt remove voicedeck` |

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 휴대폰 배지가 계속 `다시 연결 중` | PC에서 VoiceDeck이 켜져 있는지 확인 |
| QR을 찍었는데 등록 실패 | QR이 만료됐거나 이미 쓰였습니다. **VoiceDeck 시작 (QR 표시)**로 새 QR |
| "등록이 해제됐어요" | 그 기기가 삭제됐습니다. 새 QR로 다시 등록 |
| "PC가 꺼져 있거나…" | VoiceDeck 창에서 **시작**. 계속되면 **Cloudflare 다시 연결** |
| 새 세션을 눌러도 PC에 창이 안 뜸 | cmd에서 `claude --version`이 되는지, 로그인했는지 확인 |
| 검은 창에 `[오류]` | 바로 아래 메시지가 원인입니다. 로그: `%APPDATA%\VoiceDeck\relay.log`, `whisper.log` |
| Even Hub에 VoiceDeck이 안 보임 | Even 앱을 최신으로 업데이트하세요 (2.2.10 이상) |

## 보안

- **등록된 기기만** 접속할 수 있습니다. 주소나 링크가 유출돼도 등록되지 않은 기기에서는 열리지 않습니다.
- QR과 등록 링크는 한 번만, 짧은 시간만 쓸 수 있습니다.
- 프롬프트 앞부분, 실행한 명령, 파일 경로, Claude의 답변이 휴대폰과 안경에 표시됩니다.
- PC 서버를 끄면 휴대폰에서는 아무 데이터도 볼 수 없습니다.

## 플러그인 배포 (개발자용)

`ClaudeTaskViewer` 폴더에서 실행합니다. 버전은 `app.json`의 `version`이고, 올릴 때마다 높여야 합니다.

```bash
evenhub login                                   # 포털과 같은 계정으로
npm run pack                                    # app.ehpk 생성
evenhub create app.ehpk --name "VoiceDeck" --tagline "Control Claude Code by voice from your G2"   # 앱을 처음 만들 때만
evenhub upload app.ehpk -m "변경 내용"           # 두 번째 버전부터
evenhub update --description-file store/description.txt --icon store/icon.png
```

그다음 포털(hub.evenrealities.com) → Builds → 빌드 태그 → **Public** → 심사 제출. 스토어 자료(설명, 아이콘, 스크린샷)는 `store/`에, 개인정보처리방침과 약관은 저장소 루트의 `PRIVACY.md`, `TERMS.md`에 있습니다.

## 디자인

휴대폰 화면은 [Project_Design](https://github.com/HongIsaac01/Project_Design)의 **CyberPunk: Developer** UI 키트를 씁니다. 키트 사본이 `app/phone/kit/`에 들어 있습니다 (원본에서 고친 뒤 다시 복사하세요).

- 폰트: Silver (Poppy Works, CC BY 4.0, 한글 위치만 수정한 사본) — 출처는 `app/phone/kit/fonts/README.md`
