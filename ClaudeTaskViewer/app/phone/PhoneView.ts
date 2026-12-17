import './style.css'
import type { ConnState, Status } from '../core/session'
import type { PhoneState, PhoneViewModel } from './PhoneViewModel'

const STATUS: Record<Status, [string, string]> = {
  idle: ['대기', 'grey'],
  working: ['작업 중', 'blue'],
  waiting: ['확인 필요', 'orange'],
  done: ['완료', 'green'],
  ended: ['종료', 'grey'],
}
const CONN: Record<ConnState, [string, string]> = {
  off: ['연결 안 됨', 'grey'],
  connecting: ['연결 중', 'blue'],
  connected: ['연결됨', 'green'],
  reconnecting: ['다시 연결 중', 'orange'],
}

// Hook payloads (prompts, commands) are untrusted text: always escape before innerHTML.
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const badge = ([label, tone]: [string, string]) => `<span class="badge badge-${tone}">${esc(label)}</span>`

const approvalCards = (list: PhoneState['approvals']) => list.map(a => `
  <section class="card approval">
    <p class="approval-title">${badge(['허용 요청', 'orange'])} <strong>${esc(a.tool)}</strong></p>
    <p class="approval-body">${esc(a.summary)}</p>
    <div class="btn-pair">
      <button class="btn-weak-grey" data-deny="${esc(a.id)}">거부</button>
      <button class="btn-primary" data-allow="${esc(a.id)}">허용</button>
    </div>
  </section>`).join('')

const helpSheet = (st: PhoneState) => !st.help ? '' : `
  <div class="sheet-dim" data-help-close></div>
  <section class="sheet help" role="dialog" aria-label="사용 설명서">
    <h2 class="t3">사용 설명서</h2>

    <h3 class="t6 strong">👀 보기</h3>
    <p>PC에서 Claude Code가 하는 일을 휴대폰과 안경에서 실시간으로 볼 수 있어요. PC에서 서버를 켜고 화면의 QR을 <b>QR로 연결</b>로 찍으면 끝이에요.</p>

    <h3 class="t6 strong">✍️ 이어서 지시하기 <span class="muted">(선택)</span></h3>
    <p>세션을 열고 아래 입력칸에 할 일을 적어 보내면, PC의 Claude가 그 대화를 이어서 작업해요.</p>
    <p class="muted">처음엔 꺼져 있어요. 첫 화면의 <b>휴대폰·안경 지시 허용</b>을 켜면 돼요. 스위치가 안 보이면 PC의 최신 QR로 다시 연결하세요.</p>

    <h3 class="t6 strong">✅ 허용할지 물어볼 때</h3>
    <p>Claude가 파일을 읽고 고치는 건 바로 진행돼요. 명령 실행처럼 조심해야 하는 일은 먼저 물어봐요.</p>
    <ul class="steps">
      <li>안경: <b>한 번 탭 = 허용</b>, <b>두 번 탭 = 거부</b></li>
      <li>휴대폰: 카드의 <b>허용</b> / <b>거부</b> 버튼</li>
    </ul>
    <p class="muted">4분 안에 답하지 않거나 연결이 끊기면, 안전하게 자동으로 거부돼요.</p>

    <h3 class="t6 strong">🎙 음성으로 입력 <span class="muted">(선택)</span></h3>
    <p>휴대폰에 말하면 글자로 바꿔 입력칸에 넣어줘요. 음성은 내 PC에서만 처리돼요.</p>
    <p class="muted">PC에 음성 인식을 한 번 추가 설치해야 해요. 첫 화면의 <b>음성 입력</b> 스위치로 언제든 켜고 끌 수 있어요.</p>

    <h3 class="t6 strong">🔒 안전하게 쓰려면</h3>
    <ul class="steps">
      <li>QR은 10분 안에 한 번만 쓸 수 있어요. 한 번 연결되면 그 QR로는 다른 기기가 들어올 수 없어요.</li>
      <li>휴대폰을 잃어버렸다면 PC의 QR 화면에서 상태판을 열고 <b>등록 기기</b>에서 삭제하세요.</li>
    </ul>

    <button class="btn-primary" data-help-close>닫기</button>
  </section>`

const sttGuide = (st: PhoneState) => !st.sttGuide ? '' : `
  <div class="sheet-dim" data-guide-close></div>
  <section class="sheet" role="dialog" aria-label="음성 인식 설정 안내">
    <h2 class="t4">PC의 음성 인식 서버가 응답하지 않아요</h2>
    <p class="body">음성 인식은 내 PC에서 Whisper large-v3-turbo 모델로 처리해요. 기본 설치에는 들어 있지 않아서 한 번 추가 설치가 필요해요.</p>
    <ol class="steps">
          <li>서버를 켜면 PC에 Claude Code 창이 하나 열리고, 세션이 목록과 안경에 나타나요.</li>
          <li><b>왼쪽 다리</b>: 앞·뒤 스와이프로 세션 고르기 → <b>탭</b>으로 열기. 맨 위 <b>+ New session</b>을 탭하면 PC에 빈 새 세션이 열려요. 세션 화면에서 <b>스와이프</b>(양쪽 다리) = 대화 스크롤, <b>왼쪽 두 번 탭</b> = 세션 목록, 목록에서 <b>두 번 탭</b> = 앱 종료.</li>
          <li>세션 화면에서 <b>오른쪽 탭</b> = 녹음 시작 / 다시 탭 = 보내기, <b>오른쪽 두 번 탭</b> = 진행 중 작업 취소</li>
          <li>허용 요청이 뜨면 스와이프로 <b>Allow / Deny</b>를 고르고 <b>탭</b>으로 확정해요 (녹음보다 선택이 먼저).</li>
          <li>지시·새 세션은 PC에 <b>새 Claude Code 창</b>으로 열려요. Remote Control을 켜 두면 claude.ai/code에도 보여요.</li>
          <li>지시·음성·취소는 아래 <b>휴대폰·안경 지시 허용</b>을 켜야 돼요.</li>
        </ol>
    <p class="muted small"><b>이미 설치했다면:</b> 서버를 켠 직후엔 모델을 불러오느라 1분쯤 걸려요. 잠시 뒤 다시 켜보세요. 계속 이러면 PC의 <code>server/whisper.log</code>를 확인하세요.</p>
    <button class="btn-primary" data-guide-close>확인</button>
  </section>`

function ago(ts: number) {
  const m = Math.floor((Date.now() - ts) / 60000)
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.floor(m / 60)}시간 전`
}

// View: renders PhoneState as HTML and forwards user actions to the ViewModel.
export function bindPhoneView(root: HTMLElement, vm: PhoneViewModel) {
  vm.subscribe(st => render(root, st, vm))
}

function render(root: HTMLElement, st: PhoneState, vm: PhoneViewModel) {
  const { selected } = st

  root.innerHTML = selected ? `
    <header class="top">
      <button class="text-btn" data-back>‹ 세션 목록</button>
    </header>
    <main>
      <h1 class="t2">${esc(selected.name)}</h1>
      <p class="sub">${badge(STATUS[selected.status])} <span class="muted">${ago(selected.updatedAt)}</span></p>
      ${approvalCards(st.pendingForSelected)}
      ${st.canControl ? `
      <section class="card composer">
        <label class="field"><span>Claude에게 이어서 지시하기</span>
          <textarea data-draft rows="3" placeholder="예: 테스트 돌리고 실패하면 고쳐줘" ${(selected.status === 'working' || selected.status === 'waiting') || st.sending ? 'disabled' : ''}>${esc(st.draft)}</textarea></label>
        ${st.notice ? `<p class="notice">${esc(st.notice)}</p>` : ''}
        <div class="btn-pair">
          ${st.sttEnabled ? `<button class="${st.recording ? 'btn-danger' : 'btn-weak'}" data-mic>${st.recording ? '■ 듣는 중… 눌러서 끝내기' : '🎙 음성으로 입력'}</button>` : ''}
          <button class="btn-primary" data-send ${(selected.status === 'working' || selected.status === 'waiting') || st.sending ? 'disabled' : ''}>${(selected.status === 'working' || selected.status === 'waiting') ? '작업 중…' : st.sending ? '보내는 중…' : '보내기'}</button>
        </div>
        <div class="btn-pair">
          <button class="btn-weak" type="button" data-open-pc>PC에서 창 열기</button>
          <button class="btn-weak-grey" type="button" data-end>세션 종료</button>
        </div>
        <p class="muted small">지시는 PC에 새 Claude Code 창으로 열려요. Remote Control을 켜 두면 claude.ai/code에도 보여요.</p>
      </section>` : `<p class="muted small hint">${'이어서 지시하려면 첫 화면에서 "휴대폰·안경 지시 허용"을 켜세요.'}</p>`}
      <ol class="log">${selected.lines.slice().reverse().map(l => `<li>${esc(l)}</li>`).join('')}</ol>
    </main>${sttGuide(st)}${helpSheet(st)}` : `
    <header class="top">
      <h1 class="t2">VoiceDeck</h1>
      <span class="top-side">${badge(CONN[st.conn])}<button class="text-btn" data-help aria-label="사용 설명서">설명서</button></span>
    </header>
    <main>
      <div class="duo">
        <section class="card frame-double">
        <h2 class="t5">중계 서버</h2>
        <p class="muted small server-url">${st.url ? `<span title="${esc(st.url)}">${esc(st.url.replace(/^https?:\/\//, ''))}</span>` : 'QR로 연결하면 내 서버 주소가 표시돼요'}</p>
        ${st.notice ? `<p class="notice">${esc(st.notice)}</p>` : ''}
        ${st.device ? `
        <button class="btn-weak" type="button" data-disconnect>연결 해제</button>` : `
        <button class="btn-primary" type="button" data-scan>QR로 연결</button>
        <p class="muted small">PC에서 VoiceDeck을 켜면 브라우저에 QR이 열려요. 그 QR을 찍으면 이 휴대폰이 등록되고 연결돼요.</p>`}
      </section>
        <section class="card frame-double g2-card">
          <h2 class="t5">G2 안경</h2>
          ${badge(st.glasses === 'connected' ? ['연결됨', 'green'] : st.glasses === 'off' ? ['연결 안 됨', 'grey'] : ['확인 중', 'blue'])}
          <p class="muted small">${st.glasses === 'connected' ? '안경에 세션 목록이 보여요' : st.glasses === 'off' ? 'Even 앱에서 G2를 연결하고 착용하세요' : '상태 확인 중…'}</p>
        </section>
      </div>
      ${st.device ? `
      <section class="card switch-row">
        <span><span class="t6 strong">휴대폰·안경 지시 허용</span><br /><span class="muted small">켜면 여기서 Claude에게 지시하고, 도구 사용을 허용/거부해요</span></span>
        <button class="switch ${st.caps.remote ? 'on' : ''}" role="switch" aria-checked="${st.caps.remote}" aria-label="휴대폰·안경 지시 허용" data-remote ${st.conn === 'connected' ? '' : 'disabled'}></button>
      </section>` : ''}
      ${st.canControl ? `
      <section class="card switch-row">
        <span><span class="t6 strong">음성 입력</span><br /><span class="muted small">휴대폰 마이크 · 안경 오른쪽 탭 → 내 PC의 Whisper</span></span>
        <button class="switch ${st.sttEnabled ? 'on' : ''}" role="switch" aria-checked="${st.sttEnabled}" aria-label="음성 입력" data-stt></button>
      </section>
      ${st.sttEnabled ? `
      <section class="card">
        <span class="t6 strong">최대 녹음 길이</span>
        <div class="seg" role="group" aria-label="최대 녹음 길이">
          ${([[60, '1분'], [300, '5분'], [0, '탭할 때까지']] as const).map(([v, l]) => `<button type="button" aria-pressed="${st.recLimit === v}" data-rec-limit="${v}">${l}</button>`).join('')}
        </div>
      </section>` : ''}` : ''}
      ${st.device ? `
      <section class="card">
        <h2 class="t5">사용 방법</h2>
        <ol class="steps">
          <li>PC에서 Claude Code로 작업하면 아래 목록과 안경에 세션이 나타나요.</li>
          <li><b>새 세션</b>: 안경 목록 맨 위 <b>+ New session</b>을 왼쪽 탭 → 빈 세션이 열리면 오른쪽 탭으로 말하기 (휴대폰은 아래 입력칸)</li>
          <li><b>목록</b>: 앞·뒤 스와이프로 세션 고르기 → <b>탭</b>으로 열기</li>
          <li><b>세션 화면</b>: 최근 대화가 맨 위에 보여요. 스와이프로 이전 대화 스크롤, <b>왼쪽 두 번 탭</b>으로 목록 (작업은 계속 진행돼요)</li>
          <li><b>오른쪽 탭</b>: 세션을 연 상태에서 탭 → 말하기 → 다시 탭 하면 그 세션에 지시가 가요</li>
          <li>허용 요청: 앞·뒤 스와이프로 <b>Allow / Deny</b> 고르기 → <b>탭</b>으로 확정</li>
          <li><b>오른쪽 두 번 탭</b>: 세션 화면에서는 작업 취소 · <b>두 번 탭</b>(목록): 앱 종료</li>
          <li>지시·음성·취소는 아래 <b>휴대폰·안경 지시 허용</b>을 켜야 돼요.</li>
        </ol>
      </section>` : ''}
      ${approvalCards(st.approvals)}
      ${st.canControl ? `
      <section class="card composer">
        <label class="field"><span>새 세션 시작하기</span>
          <textarea data-draft rows="2" placeholder="예: 새 프로젝트 폴더 만들고 README 써줘" ${st.sending ? 'disabled' : ''}>${esc(st.draft)}</textarea></label>
        <p class="muted small">PC의 작업 폴더(server/.env의 CTV_WORK_DIR, 기본: 사용자 폴더)에서 새 Claude 세션이 시작돼요.</p>
        <div class="btn-pair">
          ${st.sttEnabled ? `<button class="${st.recording ? 'btn-danger' : 'btn-weak'}" data-mic>${st.recording ? '■ 듣는 중… 눌러서 끝내기' : '🎙 음성으로 입력'}</button>` : ''}
          <button class="btn-primary" data-send ${st.sending ? 'disabled' : ''}>${st.sending ? '보내는 중…' : '새 세션 시작'}</button>
        </div>
      </section>` : ''}
      <h2 class="t5 section-title">세션 ${st.sessions.length}개</h2>
      ${st.sessions.length ? `<ul class="rows">${st.sessions.map(s => `
        <li><button class="row" data-id="${esc(s.id)}">
          <span class="row-main"><span class="row-title">${esc(s.name)}</span>
          <span class="row-sub">${esc(s.lines.at(-1) ?? '')}</span></span>
          <span class="row-side">${badge(STATUS[s.status])}<span class="muted">${ago(s.updatedAt)}</span></span>
        </button></li>`).join('')}</ul>`
      : `<p class="empty">아직 받은 작업이 없어요.<br />PC에서 Claude Code로 작업을 시작하면 여기에 나타나요.</p>`}
    </main>${sttGuide(st)}${helpSheet(st)}`

  const draft = root.querySelector<HTMLTextAreaElement>('[data-draft]')
  draft?.addEventListener('input', () => vm.setDraft(draft.value))
  root.querySelector('[data-open-pc]')?.addEventListener('click', () => vm.openOnPc())
  root.querySelector('[data-end]')?.addEventListener('click', () => vm.endSession())
  root.querySelector('[data-send]')?.addEventListener('click', () => vm.send())
  root.querySelector('[data-mic]')?.addEventListener('click', () => vm.toggleRecording())
  root.querySelector('[data-help]')?.addEventListener('click', () => vm.showHelp(true))
  root.querySelectorAll('[data-help-close]').forEach(el => el.addEventListener('click', () => vm.showHelp(false)))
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
