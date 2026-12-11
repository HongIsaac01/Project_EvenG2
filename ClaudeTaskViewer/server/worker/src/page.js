// Page served at the Worker root: usage guide for everyone; status, history and device management only in a
// registered browser. Registering takes a one-time link from the PC (#pair=..., never sent to the server); the
// browser keeps a non-extractable P-256 key in IndexedDB and signs each connection with it.
export const PAGE = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>VoiceDeck</title>
<style>
/* CyberPunk: Developer kit tokens (github.com/HongIsaac01/Project_Design), inlined: the Worker serves one string. */
@font-face{font-family:DosStory;src:url(https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2304-2@1.0/DOSIyagiMedium.woff2) format("woff2");font-display:swap}
@font-face{font-family:TerrarumSansBitmap;src:url(https://cdn.jsdelivr.net/gh/projectnoonnu/2606-1@1.1/TerrarumSansBitmap.woff2) format("woff2");font-display:swap}
:root{color-scheme:dark;--bg:#051412;--surface:#0a201d;--surface-2:#112d29;--line:#1f4741;--fg:#e6f2ee;--mute:#8db2aa;
--cyan:#5ee6c0;--green:#c4ff4a;--yellow:#ffe02e;--magenta:#e9a2f2;--red:#e63553;--ok:var(--green);--bad:var(--red);--acc:var(--cyan);
--pixel:DosStory,sans-serif;--c:12px}
*{box-sizing:border-box}
body{margin:0;font:17px/1.55 TerrarumSansBitmap,DosStory,sans-serif;color:var(--fg);-webkit-font-smoothing:none;word-break:keep-all;overflow-wrap:anywhere;
background:repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 3px),radial-gradient(120% 70% at 50% 0%,#0f4a3e 0%,transparent 60%),radial-gradient(80% 50% at 90% 100%,#2a2350aa 0%,transparent 60%),var(--bg);background-attachment:fixed;min-height:100dvh}
main{max-width:760px;margin:auto;padding:28px 18px 60px}
h1,h2,th,.chip,button{font-family:var(--pixel);letter-spacing:.04em}
h1{font-size:32px;margin:0;color:var(--cyan);text-shadow:0 0 12px rgba(94,230,192,.45)}
h2{font-size:20px;margin:34px 0 12px;color:var(--fg)}h2::before{content:"『";color:var(--yellow)}h2::after{content:"』";color:var(--yellow)}
.sub{color:var(--mute);margin:6px 0 0}
.card{position:relative;background:var(--surface);padding:16px 18px;clip-path:polygon(var(--c) 0,100% 0,100% calc(100% - var(--c)),calc(100% - var(--c)) 100%,0 100%,0 var(--c));box-shadow:inset 0 0 0 1px var(--line)}
.card::before,.card::after{content:"";position:absolute;width:18px;height:18px;border:4px double var(--yellow);pointer-events:none}
.card::before{top:0;right:0;border-left:0;border-bottom:0}.card::after{bottom:0;left:0;border-right:0;border-top:0}
table{border-collapse:collapse;width:100%;font-size:15px;background:var(--surface)}
td,th{border-bottom:1px solid var(--line);padding:8px 8px;text-align:left;vertical-align:top}th{color:var(--cyan);font-weight:400}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:1px solid currentColor;padding:3px 12px;font-size:14px;text-transform:uppercase}
.ok{color:var(--ok)}.bad{color:var(--bad)}.mute{color:var(--mute)}code{font-size:14px;color:var(--cyan);background:var(--surface-2);padding:0 4px}a{color:var(--cyan)}
#log td:first-child{white-space:nowrap;color:var(--mute)}
.sess{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:10px 6px;color:inherit;font:inherit;cursor:pointer}
.sess::before{content:"> ";color:var(--cyan)}.sess:hover{background:var(--surface-2)}
.msg{padding:10px 14px;margin:10px 0;white-space:pre-wrap;word-break:break-word;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}
.user{background:color-mix(in srgb,var(--cyan) 18%,var(--surface));border-left:3px solid var(--cyan);margin-left:15%}
.assistant{background:var(--surface-2);border-left:3px solid var(--magenta);margin-right:8%}
.dev{display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid var(--line);padding:10px 0}.dev:last-child{border:0}
button.del{border:1px solid var(--bad);color:var(--bad);background:none;padding:4px 12px;font-size:14px;cursor:pointer}
button.del:hover{background:color-mix(in srgb,var(--red) 18%,transparent)}
input.copy{width:100%;font:14px monospace;padding:8px;border:1px solid var(--cyan);background:var(--surface-2);color:var(--fg)}
.meta{font-size:13px;color:var(--mute)}button.link{background:none;border:1px solid var(--cyan);color:var(--cyan);font-size:16px;cursor:pointer;padding:8px 16px;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}
button.link:hover{box-shadow:inset 0 0 12px rgba(94,230,192,.35)}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><main>
<h1>VoiceDeck</h1><p class="sub">Even G2 안경에서 말로 Claude Code를 제어합니다.</p>

<section id="status" hidden>
<h2>상태</h2>
<div class="card"><div class="chips" id="chips"><span class="chip mute">PC에 연결하는 중…</span></div></div>
<h2>최근 활동</h2>
<table id="log"><tr><th>시간</th><th>종류</th><th>내용</th></tr></table>
<h2>등록 기기</h2>
<div id="devs" class="card"><span class="mute">불러오는 중…</span></div>
<p><button class="link" id="invite">+ 새 기기 추가</button></p><div id="inv"></div>
<h2>대화 기록</h2>
<div id="hist" class="card"><span class="mute">불러오는 중…</span></div>
<p class="mute" style="font-size:13px">5초마다 새로고침 · 등록된 기기에서만 보여요. 잃어버린 기기는 위 목록에서 삭제하세요.</p>
</section>
<p id="gate" class="card mute" hidden></p>

<h2>안경 조작</h2>
<table>
<tr><th>화면</th><th>조작</th><th>동작</th></tr>
<tr><td>세션 목록</td><td>스와이프</td><td>세션 이동</td></tr>
<tr><td>세션 목록</td><td>탭</td><td>선택한 줄 열기 (<code>+ New session</code> = 새 세션 시작)</td></tr>
<tr><td>세션 목록</td><td>더블탭 (양쪽)</td><td>앱 종료</td></tr>
<tr><td>세션 화면</td><td>왼쪽 스와이프</td><td>대화 스크롤</td></tr>
<tr><td>세션 화면</td><td>왼쪽 탭 / 더블탭</td><td>목록으로</td></tr>
<tr><td>세션 화면</td><td>오른쪽 탭</td><td>녹음 시작</td></tr>
<tr><td>세션 화면</td><td>오른쪽 더블탭</td><td>진행 중 작업 취소</td></tr>
<tr><td>녹음 중</td><td>탭 / 더블탭</td><td>보내기 / 버리기</td></tr>
<tr><td>허용 요청</td><td>스와이프 → 탭</td><td><code>Allow</code> / <code>Deny</code> 고르고 확정</td></tr>
</table>
<p>세션 아이콘: <code>○</code> 대기 · <code>▶</code> 작업 중 · <code>!</code> 응답 필요 · <code>■</code> 완료 · <code>·</code> 닫힘</p>

<h2>문제 해결</h2>
<table>
<tr><td>휴대폰이 계속 다시 연결 중</td><td>PC에서 VoiceDeck을 켜고, 최신 QR로 다시 연결하세요.</td></tr>
<tr><td>세션이 안 보임</td><td>Claude Code를 껐다 켜세요.</td></tr>
<tr><td>음성이 안 됨</td><td>앱에서 "휴대폰·안경 지시 허용"과 "음성 입력"을 켜세요.</td></tr>
</table>
<p>대화 기록은 Claude Code의 Remote Control을 켜면 <a href="https://claude.ai/code">claude.ai/code</a>에서 볼 수 있어요.</p>
</main>
<script>
const $ = id => document.getElementById(id)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')
// Device key: private part can't be exported, even by this page. Stored as a CryptoKey object in IndexedDB.
const db = () => new Promise((ok, no) => { const r = indexedDB.open('voicedeck', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const idb = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode); const r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error) }) }
const getDev = () => idb('readonly', s => s.get('device')).catch(() => null)
const setDev = v => idb('readwrite', s => s.put(v, 'device'))
const delDev = () => idb('readwrite', s => s.delete('device'))
const gate = (m, bad) => { const g = $('gate'); g.hidden = false; g.className = 'card ' + (bad ? 'bad' : 'mute'); g.textContent = m }
const wsBase = location.origin.replace(/^http/, 'ws') + '/ws'
const deviceName = () => { const u = navigator.userAgent; return (/iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '기기')
  + ' · ' + (/Edg\\//.test(u) ? 'Edge' : /Chrome\\//.test(u) ? 'Chrome' : /Firefox\\//.test(u) ? 'Firefox' : /Safari\\//.test(u) ? 'Safari' : '브라우저') }

// Register this browser with a one-time secret: anonymous socket that may only call /devices/pair.
async function register(secret) {
  gate('이 브라우저를 등록하는 중…')
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])
  const pub = await crypto.subtle.exportKey('jwk', keys.publicKey)
  const r = await new Promise(done => {
    const ws = new WebSocket(wsBase + '?pair=1')
    ws.onmessage = e => { const m = JSON.parse(e.data)
      if (m.type === 'agent') m.online ? ws.send(JSON.stringify({ type: 'call', reqId: 'p', path: '/devices/pair', body: { secret, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }, name: deviceName(), kind: 'web' } })) : done({ body: { error: 'PC가 꺼져 있어요. PC에서 VoiceDeck을 켜고 다시 여세요.' } })
      if (m.type === 'reply') { done(m); ws.close() } }
    ws.onerror = () => done({ body: { error: '연결하지 못했어요' } })
  })
  if (r.status !== 200) return gate(r.body?.error || '등록하지 못했어요', true)
  await setDev({ id: r.body.id, keys })
  start()
}

async function start() {
  const dev = await getDev()
  if (!dev) return gate('상태판은 등록된 기기에서만 보여요. PC의 QR 화면에서 "이 브라우저를 등록하고 상태판 열기"를 누르거나, 등록된 기기의 "새 기기 추가" 링크를 여세요.')
  $('gate').hidden = true
  $('status').hidden = false
  const chip = (ok, label) => '<span class="chip ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '● ' : '○ ') + esc(label) + '</span>'
  const time = t => new Date(t).toLocaleTimeString()
  const KIND = { hook: 'Claude', window: 'PC 창', approval: '허용', stt: '음성', request: '요청', cloud: '클라우드', phone: '휴대폰', device: '기기' }
  let ws, n = 0, opened = false
  const show = (m, cls) => { $('chips').innerHTML = '<span class="chip ' + cls + '">' + esc(m) + '</span>' }
  function render(s) {
    $('chips').innerHTML = chip(true, 'PC 켜짐 · ' + time(s.startedAt) + '부터') + chip(s.cloud, '클라우드 연결')
      + chip(s.remote, '휴대폰·안경 지시 허용') + chip(s.stt, '음성 인식') + '<span class="chip">세션 ' + s.sessions + '</span>'
      + (s.waiting ? '<span class="chip bad">허용 대기 ' + s.waiting + '</span>' : '')
    $('log').innerHTML = '<tr><th>시간</th><th>종류</th><th>내용</th></tr>' + s.activity.map(a =>
      '<tr><td>' + time(a.at) + '</td><td class="' + (a.ok ? '' : 'bad') + '">' + esc(KIND[a.kind] || a.kind) + '</td><td class="' + (a.ok ? '' : 'bad') + '">' + esc(a.text) + '</td></tr>').join('')
  }
  const pending = {}
  const call = (path, body = {}) => new Promise(res => {
    if (ws?.readyState !== 1) return res({ status: 503, body: { error: 'PC에 연결되지 않았어요' } })
    const reqId = 'h' + ++n; pending[reqId] = res
    ws.send(JSON.stringify({ type: 'call', reqId, path, body }))
  })

  const devs = $('devs')
  async function devices() {
    const r = await call('/devices')
    if (r.status !== 200) return devs.innerHTML = '<span class="bad">' + esc(r.body?.error || '불러오지 못했어요') + '</span>'
    devs.innerHTML = r.body.devices.map(d => '<div class="dev"><span><b>' + esc(d.name) + '</b>' + (d.self ? ' <span class="ok">(이 기기)</span>' : '')
      + '<br><span class="meta">' + (d.kind === 'app' ? 'Even 앱' : '브라우저') + ' · 등록 ' + new Date(d.createdAt).toLocaleDateString() + ' · 마지막 접속 ' + new Date(d.lastSeen).toLocaleString() + '</span></span>'
      + '<button class="del" data-del="' + esc(d.id) + '" data-self="' + (d.self ? 1 : '') + '" data-name="' + esc(d.name) + '">삭제</button></div>').join('') || '<span class="mute">등록된 기기가 없어요</span>'
  }
  devs.onclick = async e => {
    const b = e.target.closest('[data-del]'); if (!b) return
    if (!confirm((b.dataset.self ? '이 기기를' : '"' + b.dataset.name + '"을(를)') + ' 삭제할까요? 삭제한 기기는 바로 끊기고, 다시 쓰려면 새로 등록해야 해요.')) return
    const r = await call('/devices/remove', { id: b.dataset.del })
    if (r.status !== 200) return alert(r.body?.error || '삭제하지 못했어요')
    if (b.dataset.self) { await delDev(); location.reload() } else devices()
  }
  $('invite').onclick = async () => {
    const r = await call('/pairing/new', { long: true })
    if (r.status !== 200) return $('inv').innerHTML = '<p class="bad">' + esc(r.body?.error || '만들지 못했어요') + '</p>'
    const link = location.origin + '/#pair=' + encodeURIComponent(r.body.secret)
    $('inv').innerHTML = '<div class="card"><p>새 기기의 브라우저에서 이 링크를 여세요. <b>30분 안에 한 번만</b> 쓸 수 있어요.</p><input class="copy" readonly value="' + esc(link) + '" onclick="this.select()"></div>'
  }

  const hist = $('hist')
  async function sessions() {
    const r = await call('/history')
    if (r.status !== 200) return hist.innerHTML = '<span class="bad">' + esc(r.body?.error || '불러오지 못했어요') + '</span>'
    if (!r.body.sessions.length) return hist.innerHTML = '<span class="mute">기록이 없어요</span>'
    hist.innerHTML = r.body.sessions.map(x => '<button class="sess" data-id="' + esc(x.id) + '"><b>' + esc(x.title || '(빈 세션)') + '</b><br><span class="meta">'
      + new Date(x.updatedAt).toLocaleString() + ' · ' + esc(x.cwd) + '</span></button>').join('')
  }
  async function open(id) {
    hist.innerHTML = '<span class="mute">불러오는 중…</span>'
    const r = await call('/history/session', { id })
    if (r.status !== 200) return hist.innerHTML = '<button class="link" data-back>← 목록</button><p class="bad">' + esc(r.body?.error || '불러오지 못했어요') + '</p>'
    const b = r.body
    hist.innerHTML = '<button class="link" data-back>← 목록</button>' + (b.total > b.messages.length ? '<p class="meta">최근 ' + b.messages.length + '개만 표시 (전체 ' + b.total + '개)</p>' : '')
      + b.messages.map(m => '<div class="msg ' + m.role + '">' + esc(m.text) + '<div class="meta">' + (m.at ? new Date(m.at).toLocaleString() : '') + '</div></div>').join('')
  }
  hist.onclick = e => { const t = e.target.closest('[data-id],[data-back]'); if (t) t.dataset.back !== undefined ? sessions() : open(t.dataset.id) }
  const poll = () => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'call', reqId: 'st' + ++n, path: '/status', body: {} }))

  async function connect() {
    const ts = Date.now()
    const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, dev.keys.privateKey, new TextEncoder().encode('voicedeck:' + dev.id + ':' + ts)))
    ws = new WebSocket(wsBase + '?device=' + encodeURIComponent(dev.id) + '&ts=' + ts + '&sig=' + sig)
    ws.onopen = () => { opened = true; poll(); devices(); if (hist.querySelector('.mute')) sessions() }
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data) } catch { return }
      if (m.type === 'agent') m.online ? (poll(), devices()) : show('PC가 꺼져 있거나 연결되지 않았어요', 'bad')
      if (m.type === 'reply' && pending[m.reqId]) { pending[m.reqId](m); delete pending[m.reqId] }
      if (m.type === 'reply' && String(m.reqId).startsWith('st')) m.status === 200 ? render(m.body) : show(m.body?.error || '상태를 가져오지 못했어요', 'bad')
    }
    ws.onclose = async e => {
      if (e.code === 4001 || (!opened && e.code === 1006 && !(await probe()))) { // removed, or not on the PC's list anymore
        await delDev(); $('status').hidden = true
        return gate('이 기기는 등록이 해제됐어요. 다시 쓰려면 PC나 다른 등록 기기에서 새로 등록하세요.', true)
      }
      opened = false; show('연결 끊김 · 다시 연결하는 중…', 'bad'); setTimeout(connect, 5000)
    }
  }
  // Rejected handshake looks like any network error (1006): if an anonymous socket gets through, the server is up.
  const probe = () => new Promise(ok => { const w = new WebSocket(wsBase + '?pair=1'); w.onopen = () => { w.close(); ok(false) }; w.onerror = () => ok(true) })
  connect(); setInterval(poll, 5000)
}

const secret = new URLSearchParams(location.hash.slice(1)).get('pair')
history.replaceState(null, '', location.pathname) // keep the one-time secret out of the address bar and history
secret ? register(secret) : start()
</script></body></html>`
