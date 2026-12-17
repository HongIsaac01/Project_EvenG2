import './style.css'
import type { ConnState, Status } from '../core/session'
import type { PhoneState, PhoneViewModel } from './PhoneViewModel'
import { t } from '../core/i18n'

const STATUS: Record<Status, [string, string]> = {
  idle: [t('대기', 'Idle'), 'grey'],
  working: [t('작업 중', 'Working'), 'blue'],
  waiting: [t('확인 필요', 'Needs you'), 'orange'],
  done: [t('완료', 'Done'), 'green'],
  ended: [t('종료', 'Ended'), 'grey'],
}
const CONN: Record<ConnState, [string, string]> = {
  off: [t('연결 안 됨', 'Not connected'), 'grey'],
  connecting: [t('연결 중', 'Connecting'), 'blue'],
  connected: [t('연결됨', 'Connected'), 'green'],
  reconnecting: [t('다시 연결 중', 'Reconnecting'), 'orange'],
}

// Hook payloads (prompts, commands) are untrusted text: always escape before innerHTML.
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const badge = ([label, tone]: [string, string]) => `<span class="badge badge-${tone}">${esc(label)}</span>`

const approvalCards = (list: PhoneState['approvals']) => list.map(a => `
  <section class="card approval">
    <p class="approval-title">${badge([t('허용 요청', 'Approval'), 'orange'])} <strong>${esc(a.tool)}</strong></p>
    <p class="approval-body">${esc(a.summary)}</p>
    <div class="btn-pair">
      <button class="btn-weak-grey" data-deny="${esc(a.id)}">${t('거부', 'Deny')}</button>
      <button class="btn-primary" data-allow="${esc(a.id)}">${t('허용', 'Allow')}</button>
    </div>
  </section>`).join('')

const sttGuide = (st: PhoneState) => !st.sttGuide ? '' : `
  <div class="sheet-dim" data-guide-close></div>
  <section class="sheet" role="dialog" aria-label="${t('음성 인식 설정 안내', 'Voice input setup')}">
    <h2 class="t4">${t('PC의 음성 인식 서버가 응답하지 않아요', 'The PC\'s voice server isn\'t responding')}</h2>
    <p class="body">${t('음성 인식은 내 PC에서 Whisper large-v3-turbo 모델로 처리해요. 기본 설치에는 들어 있지 않아서 한 번 추가 설치가 필요해요.', 'Speech is turned into text on your own PC with the Whisper large-v3-turbo model. It is not in the basic install, so it needs a one-time extra install.')}</p>
    <ol class="steps">
      <li>${t('PC에서 <b>VoiceDeck</b> 창을 여세요.', 'Open the <b>VoiceDeck</b> window on the PC.')}</li>
      <li>${t('<b>설정</b> → <b>음성 입력 설치</b>를 누르세요. 몇 분 걸려요.', 'Click <b>Settings</b> → <b>Install voice input</b>. It takes a few minutes.')}</li>
    </ol>
    <p class="muted small">${t('<b>이미 설치했다면:</b> 서버를 켠 직후엔 모델을 불러오느라 1분쯤 걸려요. 잠시 뒤 다시 켜보세요. 계속 이러면 PC의 <code>server/whisper.log</code>를 확인하세요.', '<b>Already installed?</b> Right after the server starts, loading the model takes about a minute. Try again shortly. If it keeps failing, check <code>whisper.log</code> on the PC.')}</p>
    <button class="btn-primary" data-guide-close>${t('확인', 'OK')}</button>
  </section>`

function ago(ts: number) {
  const m = Math.floor((Date.now() - ts) / 60000)
  return m < 1 ? t('방금', 'just now') : m < 60 ? t(`${m}분 전`, `${m} min ago`) : t(`${Math.floor(m / 60)}시간 전`, `${Math.floor(m / 60)} h ago`)
}

// View: renders PhoneState as HTML and forwards user actions to the ViewModel.
export function bindPhoneView(root: HTMLElement, vm: PhoneViewModel) {
  vm.subscribe(st => render(root, st, vm))
}

function render(root: HTMLElement, st: PhoneState, vm: PhoneViewModel) {
  const { selected } = st

  root.innerHTML = selected ? `
    <header class="top">
      <button class="text-btn" data-back>${t('‹ 세션 목록', '‹ Sessions')}</button>
    </header>
    <main>
      <h1 class="t2">${esc(selected.name)}</h1>
      <p class="sub">${badge(STATUS[selected.status])} <span class="muted">${ago(selected.updatedAt)}</span></p>
      ${approvalCards(st.pendingForSelected)}
      ${st.canControl ? `
      <section class="card composer">
        <label class="field"><span>${t('Claude에게 이어서 지시하기', 'Continue with Claude')}</span>
          <textarea data-draft rows="3" placeholder="${t('예: 테스트 돌리고 실패하면 고쳐줘', 'e.g. run the tests and fix any failures')}" ${(selected.status === 'working' || selected.status === 'waiting') || st.sending ? 'disabled' : ''}>${esc(st.draft)}</textarea></label>
        ${st.notice ? `<p class="notice">${esc(st.notice)}</p>` : ''}
        <div class="btn-pair">
          ${st.sttEnabled ? `<button class="${st.recording ? 'btn-danger' : 'btn-weak'}" data-mic>${st.recording ? t('■ 듣는 중… 눌러서 끝내기', '■ Listening… tap to stop') : t('🎙 음성으로 입력', '🎙 Voice input')}</button>` : ''}
          <button class="btn-primary" data-send ${(selected.status === 'working' || selected.status === 'waiting') || st.sending ? 'disabled' : ''}>${(selected.status === 'working' || selected.status === 'waiting') ? t('작업 중…', 'Working…') : st.sending ? t('보내는 중…', 'Sending…') : t('보내기', 'Send')}</button>
        </div>
        <div class="btn-pair">
          <button class="btn-weak" type="button" data-open-pc>${t('PC에서 창 열기', 'Open on PC')}</button>
          <button class="btn-weak-grey" type="button" data-end>${t('세션 종료', 'End session')}</button>
        </div>
        <p class="muted small">${t('지시는 PC에 새 Claude Code 창으로 열려요. Remote Control을 켜 두면 claude.ai/code에도 보여요.', 'Instructions open in a new Claude Code window on the PC. With Remote Control on, they also show on claude.ai/code.')}</p>
      </section>` : `<p class="muted small hint">${t('이어서 지시하려면 첫 화면에서 "휴대폰·안경 지시 허용"을 켜세요.', 'To send instructions, turn on "Allow phone & glasses control" on the home screen.')}</p>`}
      <ol class="log">${selected.lines.slice().reverse().map(l => `<li>${esc(l)}</li>`).join('')}</ol>
    </main>${sttGuide(st)}` : `
    <header class="top">
      <h1 class="t2">VoiceDeck</h1>
      <span class="top-side">${badge(CONN[st.conn])}</span>
    </header>
    <main>
      <div class="duo">
        <section class="card frame-double">
        <h2 class="t5">${t('중계 서버', 'Relay server')}</h2>
        <p class="muted small server-url">${st.url ? `<span title="${esc(st.url)}">${esc(st.url.replace(/^https?:\/\//, ''))}</span>` : t('QR로 연결하면 내 서버 주소가 표시돼요', 'Your server address shows after pairing with the QR')}</p>
        ${st.notice ? `<p class="notice">${esc(st.notice)}</p>` : ''}
        ${st.device ? `
        <button class="btn-weak" type="button" data-disconnect>${t('연결 해제', 'Disconnect')}</button>` : `
        <button class="btn-primary" type="button" data-scan>${t('QR로 연결', 'Pair with QR')}</button>
        <p class="muted small">${t('PC에서 VoiceDeck을 켜면 브라우저에 QR이 열려요. 그 QR을 찍으면 이 휴대폰이 등록되고 연결돼요.', 'Start VoiceDeck on the PC and a QR code opens. Take a photo of it to register and connect this phone.')}</p>`}
      </section>
        <section class="card frame-double g2-card">
          <h2 class="t5">${t('G2 안경', 'G2 glasses')}</h2>
          ${badge(st.glasses === 'connected' ? [t('연결됨', 'Connected'), 'green'] : st.glasses === 'off' ? [t('연결 안 됨', 'Not connected'), 'grey'] : [t('확인 중', 'Checking'), 'blue'])}
          <p class="muted small">${st.glasses === 'connected' ? t('안경에 세션 목록이 보여요', 'Sessions are shown on the glasses') : st.glasses === 'off' ? t('Even 앱에서 G2를 연결하고 착용하세요', 'Connect your G2 in the Even app and put them on') : t('상태 확인 중…', 'Checking…')}</p>
        </section>
      </div>
      ${st.device ? `
      <section class="card switch-row">
        <span><span class="t6 strong">${t('휴대폰·안경 지시 허용', 'Allow phone & glasses control')}</span><br /><span class="muted small">켜면 여기서 Claude에게 지시하고, 도구 사용을 허용/거부해요</span></span>
        <button class="switch ${st.caps.remote ? 'on' : ''}" role="switch" aria-checked="${st.caps.remote}" aria-label="${t('휴대폰·안경 지시 허용', 'Allow phone & glasses control')}" data-remote ${st.conn === 'connected' ? '' : 'disabled'}></button>
      </section>` : ''}
      ${st.canControl ? `
      <section class="card switch-row">
        <span><span class="t6 strong">${t('음성 입력', 'Voice input')}</span><br /><span class="muted small">휴대폰 마이크 · 안경 오른쪽 탭 → 내 PC의 Whisper</span></span>
        <button class="switch ${st.sttEnabled ? 'on' : ''}" role="switch" aria-checked="${st.sttEnabled}" aria-label="${t('음성 입력', 'Voice input')}" data-stt></button>
      </section>
      ${st.sttEnabled ? `
      <section class="card">
        <span class="t6 strong">${t('최대 녹음 길이', 'Max recording length')}</span>
        <div class="seg" role="group" aria-label="${t('최대 녹음 길이', 'Max recording length')}">
          ${([[60, t('1분', '1 min')], [300, t('5분', '5 min')], [0, t('탭할 때까지', 'Until tap')]] as const).map(([v, l]) => `<button type="button" aria-pressed="${st.recLimit === v}" data-rec-limit="${v}">${l}</button>`).join('')}
        </div>
      </section>` : ''}` : ''}
      ${st.device ? `
      <section class="card">
        <h2 class="t5">${t('안경 사용 방법', 'Glasses controls')}</h2>
        <ol class="steps">
          <li>${t('<b>목록</b>: 스와이프로 세션 고르기 → <b>탭</b>으로 열기. 맨 위 <b>+ New session</b> = 새 세션, <b>두 번 탭</b> = 앱 종료', '<b>List</b>: swipe to pick a session → <b>tap</b> to open. <b>+ New session</b> at the top starts one, <b>double-tap</b> exits')}</li>
          <li>${t('<b>세션 화면</b>: 스와이프 = 대화 스크롤 (최신이 맨 아래), <b>왼쪽 두 번 탭</b> = 목록', '<b>Session</b>: swipe = scroll the chat (newest at the bottom), <b>left double-tap</b> = list')}</li>
          <li>${t('<b>오른쪽 탭</b> = 말하기 → 다시 탭 = 보내기, <b>오른쪽 두 번 탭</b> = 작업 취소', '<b>Right tap</b> = speak → tap again = send, <b>right double-tap</b> = cancel the task')}</li>
          <li>${t('허용 요청: 스와이프로 <b>Allow / Deny</b> 고르기 → <b>탭</b>으로 확정', 'Approval: swipe to <b>Allow / Deny</b> → <b>tap</b> to confirm')}</li>
          <li>${t('자세한 설명서는 PC의 VoiceDeck 창에 있어요.', 'The full manual is in the VoiceDeck window on the PC.')}</li>
        </ol>
      </section>` : ''}
      ${approvalCards(st.approvals)}
      ${st.canControl ? `
      <section class="card composer">
        <label class="field"><span>${t('새 세션 시작하기', 'Start a new session')}</span>
          <textarea data-draft rows="2" placeholder="${t('예: 새 프로젝트 폴더 만들고 README 써줘', 'e.g. create a project folder and write a README')}" ${st.sending ? 'disabled' : ''}>${esc(st.draft)}</textarea></label>
        <p class="muted small">${t('PC의 작업 폴더(server/.env의 CTV_WORK_DIR, 기본: 사용자 폴더)에서 새 Claude 세션이 시작돼요.', 'A new Claude session starts in the PC\'s work folder (CTV_WORK_DIR, default: your user folder).')}</p>
        <div class="btn-pair">
          ${st.sttEnabled ? `<button class="${st.recording ? 'btn-danger' : 'btn-weak'}" data-mic>${st.recording ? t('■ 듣는 중… 눌러서 끝내기', '■ Listening… tap to stop') : t('🎙 음성으로 입력', '🎙 Voice input')}</button>` : ''}
          <button class="btn-primary" data-send ${st.sending ? 'disabled' : ''}>${st.sending ? t('보내는 중…', 'Sending…') : t('새 세션 시작', 'Start session')}</button>
        </div>
      </section>` : ''}
      <h2 class="t5 section-title">${t(`세션 ${st.sessions.length}개`, `${st.sessions.length} sessions`)}</h2>
      ${st.sessions.length ? `<ul class="rows">${st.sessions.map(s => `
        <li><button class="row" data-id="${esc(s.id)}">
          <span class="row-main"><span class="row-title">${esc(s.name)}</span>
          <span class="row-sub">${esc(s.lines.at(-1) ?? '')}</span></span>
          <span class="row-side">${badge(STATUS[s.status])}<span class="muted">${ago(s.updatedAt)}</span></span>
        </button></li>`).join('')}</ul>`
      : `<p class="empty">${t('아직 받은 작업이 없어요.<br />PC에서 Claude Code로 작업을 시작하면 여기에 나타나요.', 'No sessions yet.<br />Start working with Claude Code on the PC and they show up here.')}</p>`}
    </main>${sttGuide(st)}`

  const draft = root.querySelector<HTMLTextAreaElement>('[data-draft]')
  draft?.addEventListener('input', () => vm.setDraft(draft.value))
  root.querySelector('[data-open-pc]')?.addEventListener('click', () => vm.openOnPc())
  root.querySelector('[data-end]')?.addEventListener('click', () => vm.endSession())
  root.querySelector('[data-send]')?.addEventListener('click', () => vm.send())
  root.querySelector('[data-mic]')?.addEventListener('click', () => vm.toggleRecording())
  root.querySelector('[data-stt]')?.addEventListener('click', () => vm.toggleStt())
  root.querySelectorAll<HTMLElement>('[data-rec-limit]').forEach(b => b.addEventListener('click', () => vm.setRecLimit(Number(b.dataset.recLimit))))
  root.querySelector('[data-remote]')?.addEventListener('click', () => vm.toggleRemote())
  root.querySelectorAll('[data-guide-close]').forEach(el => el.addEventListener('click', () => vm.closeGuide()))
  root.querySelectorAll<HTMLElement>('[data-allow]').forEach(el => el.addEventListener('click', () => vm.decide(el.dataset.allow!, true)))
  root.querySelectorAll<HTMLElement>('[data-deny]').forEach(el => el.addEventListener('click', () => vm.decide(el.dataset.deny!, false)))
  root.querySelector('[data-scan]')?.addEventListener('click', () => vm.scan())
  root.querySelector('[data-disconnect]')?.addEventListener('click', () => vm.disconnect())
  root.querySelector('[data-back]')?.addEventListener('click', () => vm.select(null))
  root.querySelectorAll<HTMLElement>('[data-id]').forEach(el => el.addEventListener('click', () => vm.select(el.dataset.id!)))
}
