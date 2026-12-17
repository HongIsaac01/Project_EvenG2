// VoiceDeck management window: a tiny local server (127.0.0.1 only) + a Chrome app window.
// `ctv app` opens it; the server runs detached and exits after 10 idle minutes.
// Security: every /api call needs the per-launch token (Authorization header, so other web pages can't call it:
// no CORS headers are sent) and a 127.0.0.1 Host header (blocks DNS rebinding).
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_DIR, DATA_DIR, PACKAGED, dataFile } from './paths.mjs'
import { parseEnv } from 'node:util'
import { ENV_PATH, setEnv } from './env.mjs'
import pkg from '../package.json' with { type: 'json' }

// Update check: newest GitHub release, checked when the window starts, then once a day; any failure just means "no update shown".
const RELEASES = 'https://api.github.com/repos/HongIsaac01/Project_EvenG2/releases/latest'
let latest = { at: 0, version: '', url: '' }
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
async function update() {
  if (Date.now() - latest.at > 86_400_000) {
    latest.at = Date.now()
    try {
      const r = await (await fetch(RELEASES, { headers: { 'User-Agent': 'VoiceDeck' }, signal: AbortSignal.timeout(5000) })).json()
      const v = String(r.tag_name ?? '').replace(/^server-v/, '')
      if (/^\d+\.\d+\.\d+$/.test(v) && String(r.html_url).startsWith('https://github.com/')) latest = { at: latest.at, version: v, url: r.html_url }
    } catch {}
  }
  return latest.version && newer(latest.version, pkg.version) ? latest : null
}

const PORT = 8790
const HF_CACHE = join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub', 'models--mobiuslabsgmbh--faster-whisper-large-v3-turbo')
const IDLE_MS = 10 * 60_000
const win = process.platform === 'win32'
const STATE = dataFile('.manager.json')
// Page + kit: next to ctv.exe when packaged, in the source tree otherwise.
const WEB = PACKAGED ? join(APP_DIR, 'manager') : fileURLToPath(new URL('../manager', import.meta.url))
const KIT = PACKAGED ? join(APP_DIR, 'manager', 'kit') : fileURLToPath(new URL('../../app/phone/kit', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' }

// Re-read on every call (deploy / stt-setup change it while the window is open); not loaded into process.env
// so spawned ctv commands load it themselves.
const env = () => { try { return parseEnv(readFileSync(ENV_PATH, 'utf8')) } catch { return {} } }
const self = (...args) => PACKAGED ? [process.execPath, args] : [process.execPath, [fileURLToPath(new URL('./ctv.mjs', import.meta.url)), ...args]]
const alive = name => { try { process.kill(Number(readFileSync(dataFile(`.${name}.pid`), 'utf8')), 0); return true } catch { return false } }
const run = (...args) => new Promise(ok => { const [c, a] = self(...args); spawn(c, a, { stdio: 'ignore', windowsHide: true }).on('exit', ok).on('error', ok) })
// Commands that ask questions or show progress get their own console window.
function inConsole(...args) {
  const [c, a] = self(...args)
  if (win) return spawn('cmd.exe', ['/c', 'start', 'VoiceDeck', c, ...a], { detached: true, stdio: 'ignore' }).unref()
  for (const term of ['x-terminal-emulator', 'gnome-terminal', 'konsole', 'xterm']) {
    if (spawnSync('which', [term], { stdio: 'ignore' }).status === 0) {
      return spawn(term, term === 'gnome-terminal' ? ['--', c, ...a] : ['-e', c, ...a], { detached: true, stdio: 'ignore' }).unref()
    }
  }
  throw new Error(`터미널을 찾지 못했어요. 직접 실행하세요: ctv ${args.join(' ')}`)
}

async function relay(path, body) {
  const e = env()
  const r = await fetch(`http://127.0.0.1:${e.PORT || 8788}${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${e.CTV_CONTROL_TOKEN}` }, body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `relay ${r.status}`)
  return r.json()
}

const api = {
  async status() {
    const e = env()
    const running = alive('relay')
    let devices = []
    if (running) devices = (await relay('/devices').catch(() => ({ devices: [] }))).devices
    return { running, stt: alive('whisper'), sttInstalled: e.CTV_STT === '1', url: e.CTV_WORKER_URL || '', devices, platform: process.platform, dataDir: DATA_DIR, version: pkg.version, update: await update() }
  },
  async start() { await run('start', '--no-qr'); return api.status() },
  async stop() { await run('stop'); return api.status() },
  async qr() {
    globalThis.ctvQrLib = true
    const { qrSvg } = await import('./qr.mjs')
    const url = env().CTV_WORKER_URL
    if (!url) throw new Error('중계 서버가 아직 없어요. "Cloudflare 다시 연결"을 먼저 하세요.')
    const [app, web] = [await relay('/pairing/new', { long: false }), await relay('/pairing/new', { long: true })]
    return { svg: qrSvg(`ctv://pair?secret=${encodeURIComponent(app.secret)}&url=${encodeURIComponent(url)}`), web: `${url}/#pair=${encodeURIComponent(web.secret)}` }
  },
  // Same data as the Worker status page, read straight from the local relay.
  async dash() { return relay('/status') },
  async history() { return relay('/history') },
  async session({ id }) { return relay('/history/session', { id: String(id).slice(0, 64) }) },
  async removeDevice({ id }) { await relay('/devices/remove', { id: String(id).slice(0, 64) }); return api.status() },
  async deploy() { inConsole('deploy'); return { ok: true } },
  async sttSetup() { inConsole('stt-setup'); return { ok: true } },
  async claudeSetup() { inConsole('claude-setup'); return { ok: true } },
  // Old installs (<= 0.7.1) downloaded the Whisper model into the Hugging Face cache; current ones use DATA_DIR.
  async clearCache() {
    if (!existsSync(HF_CACHE)) return { removed: false }
    rmSync(HF_CACHE, { recursive: true, force: true })
    return { removed: true }
  },
  // Voice only: VoiceDeck's own Python environment and model (Python itself stays installed).
  async removeVoice() {
    const was = alive('relay')
    await run('stop') // also stops the voice server, which holds the venv open
    for (const d of [dataFile('whisper-venv'), dataFile('whisper-model'), HF_CACHE]) rmSync(d, { recursive: true, force: true })
    setEnv('CTV_STT', '0')
    if (was) await run('start', '--no-qr')
    return api.status()
  },
  // keepData: remove the program only; settings, devices and the voice model stay for a reinstall.
  async uninstall({ keepData } = {}) {
    const unins = join(APP_DIR, 'unins000.exe') // written by the Inno Setup installer
    if (!win || !existsSync(unins)) throw new Error('Linux에서는 터미널에서 실행하세요: sudo apt remove voicedeck')
    await run('stop')
    spawn(unins, keepData ? ['/KEEPDATA=1'] : [], { detached: true, stdio: 'ignore' }).unref()
    setTimeout(() => process.exit(0), 500) // let the uninstaller replace our files
    return { ok: true }
  },
}

function serve(token) {
  let idle = setTimeout(() => process.exit(0), IDLE_MS)
  http.createServer(async (req, res) => {
    if (req.headers.host !== `127.0.0.1:${PORT}`) return res.writeHead(403).end()
    clearTimeout(idle); idle = setTimeout(() => process.exit(0), IDLE_MS)
    const url = new URL(req.url, 'http://x')
    if (url.pathname.startsWith('/api/')) {
      const fn = api[url.pathname.slice(5)]
      if (req.method !== 'POST' || !fn) return res.writeHead(404).end()
      if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(401).end()
      let body = ''
      for await (const c of req) { body += c; if (body.length > 10_000) return res.writeHead(413).end() }
      try {
        const out = await fn(body ? JSON.parse(body) : {})
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out))
      } catch (e) { res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: e.message })) }
      return
    }
    // Static: / -> index.html, /kit/* -> design kit. normalize + prefix check keeps requests inside the folder.
    const [root, rel] = url.pathname.startsWith('/kit/') ? [KIT, url.pathname.slice(5)] : [WEB, url.pathname === '/' ? 'index.html' : url.pathname.slice(1)]
    const file = normalize(join(root, decodeURIComponent(rel)))
    if (!file.startsWith(normalize(root)) || !existsSync(file)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(readFileSync(file))
  }).listen(PORT, '127.0.0.1')
}

// Chrome (or Edge / Chromium) in app mode: no tabs or address bar, looks like its own program.
function browser() {
  const pe = process.env
  const list = win
    ? [pe.ProgramFiles, pe['ProgramFiles(x86)'], pe.LOCALAPPDATA].filter(Boolean).flatMap(d => [join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'), join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']
  return list.find(p => win ? existsSync(p) : spawnSync('which', [p], { stdio: 'ignore' }).status === 0)
}

async function ping(token) {
  return fetch(`http://127.0.0.1:${PORT}/api/status`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false)
}

export async function main() {
  if (process.argv.includes('--serve')) return serve(process.env.CTV_MANAGER_TOKEN)
  let token
  try { token = JSON.parse(readFileSync(STATE, 'utf8')).token } catch {}
  if (!token || !await ping(token)) { // not running yet: start the detached server
    token = randomBytes(24).toString('base64url')
    writeFileSync(STATE, JSON.stringify({ token }), { mode: 0o600 })
    const [c, a] = self('app', '--serve')
    spawn(c, a, { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, CTV_MANAGER_TOKEN: token } }).unref()
    for (let i = 0; i < 40 && !await ping(token); i++) await new Promise(ok => setTimeout(ok, 250))
  }
  const page = `http://127.0.0.1:${PORT}/#${token}`
  const b = browser()
  if (b) spawn(b, [`--app=${page}`, '--window-size=520,820'], { detached: true, stdio: 'ignore' }).unref()
  else spawn(win ? 'cmd' : 'xdg-open', win ? ['/c', 'start', '', page] : [page], { detached: true, stdio: 'ignore' }).unref()
}
