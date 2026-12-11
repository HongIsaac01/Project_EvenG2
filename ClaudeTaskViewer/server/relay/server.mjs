// Relay: Claude Code hooks POST here. The phone reaches it through your cloud relay
// (server/worker, see bridge.mjs); a local SSE stream at /events is kept for testing.
// Optional (off by default): remote prompts, tool approvals, speech-to-text proxy.
// Node stdlib only. Run: npm run relay (settings from server/.env, see README).
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { summarize } from './summarize.mjs'
import { loadEnv, setEnv } from './env.mjs'
import { PACKAGED } from './paths.mjs'
import { listSessions, readSession } from './history.mjs'
import { listDevices, newPairing, pair, publicKeys, removeDevice, touch } from './devices.mjs'
import { startBridge } from './bridge.mjs'

loadEnv()
const PORT = Number(process.env.PORT ?? 8788)
const VIEW_TOKEN = process.env.CTV_TOKEN
const CONTROL_TOKEN = process.env.CTV_CONTROL_TOKEN
// Switched from the app (POST /remote, control token only); saved to server/.env so it survives restarts.
let remoteOn = process.env.CTV_REMOTE_CONTROL === '1' && !!CONTROL_TOKEN
const WHISPER_URL = (process.env.CTV_WHISPER_URL || 'http://127.0.0.1:8789').replace(/\/$/, '')
const CLAUDE_BIN = process.env.CTV_CLAUDE_BIN || 'claude'
// Folder where sessions started from the phone/glasses run (default: <home>/claude-work).
// Not the home folder itself: Claude Code never remembers "trust this folder" for home, so it would ask every time.
const WORK_DIR = process.env.CTV_WORK_DIR || join(homedir(), 'claude-work')
// Relay on Windows, Claude Code inside WSL: run `wsl --cd <cwd> -- claude ...` instead.
const VIA_WSL = process.platform === 'win32' && process.env.CTV_CLAUDE_VIA_WSL === '1'
if (!process.env.CTV_WORK_DIR && !VIA_WSL) mkdirSync(WORK_DIR, { recursive: true })
const APPROVAL_TIMEOUT_MS = Number(process.env.CTV_APPROVAL_TIMEOUT_S ?? 240) * 1000
if (!VIEW_TOKEN) {
  console.error('CTV_TOKEN missing. Run: npm run token')
  process.exit(1)
}

const MAX_LINES = 300 // whole-session log for the glasses (paged there)
const MAX_SESSIONS = 20 // glasses list holds 20 items
const MAX_BODY = 1_000_000
const MAX_AUDIO = 8_000_000 // ~4 min of 16 kHz s16le mono
const MAX_PROMPT = 4000

// shortcut: state lives in memory only, lost on relay restart; persist to disk if that matters.
const sessions = new Map() // id -> { id, name, status, updatedAt, lines, running, cwd }
const approvals = new Map() // id -> { id, sessionId, tool, summary, createdAt, resolve }
const clients = new Set()
let sttReady = false

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
}

function safeEqual(a, b) {
  if (!b) return false
  const x = Buffer.from(String(a)), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// 'control' implies 'view'. EventSource can't set headers, so SSE passes the token as a query param.
function roleOf(req, url) {
  const t = req.headers.authorization?.replace(/^Bearer /, '') ?? url.searchParams.get('token') ?? ''
  if (safeEqual(t, CONTROL_TOKEN)) return 'control'
  if (safeEqual(t, VIEW_TOKEN)) return 'view'
  return null
}

function send(res, code, body) {
  res.writeHead(code, { ...CORS, 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', c => {
      size += c.length
      if (size > limit) { reject(new Error('too large')); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

const pub = ({ id, name, status, updatedAt, lines, running }) => ({ id, name, status, updatedAt, lines, running: !!running })
const pubApproval = ({ id, sessionId, tool, summary, createdAt }) => ({ id, sessionId, tool, summary, createdAt })
// stt = the local Whisper server answers (independent of the remote switch; /transcribe still needs it on).
const caps = () => ({ remote: remoteOn, stt: sttReady })
const snapshot = () => ({
  type: 'snapshot',
  sessions: [...sessions.values()].map(pub),
  approvals: [...approvals.values()].map(pubApproval),
  caps: caps(),
})

// Status page (Worker /#token): recent activity and errors, never full prompts or replies.
const activity = [] // { at, kind, ok, text }
const startedAt = Date.now()
function act(kind, ok, text = '') {
  activity.push({ at: Date.now(), kind, ok, text: String(text).replace(/[\r\n]+/g, ' ').slice(0, 80) })
  if (activity.length > 100) activity.shift()
  if (!ok) console.error(`[${kind}] ${text}`)
}
const status = () => ({
  startedAt, version: process.env.npm_package_version || '', platform: process.platform,
  cloud: bridge?.online() ?? false, stt: sttReady, remote: remoteOn, sessions: sessions.size,
  waiting: approvals.size, activity: activity.slice().reverse(),
})

let bridge = null
function broadcast(msg) {
  const data = `data: ${JSON.stringify(msg)}\n\n`
  for (const res of clients) res.write(data)
  bridge?.broadcast(msg)
}
const pushSession = s => broadcast({ type: 'session', session: pub(s) })
const pushApprovals = () => broadcast({ type: 'approvals', approvals: [...approvals.values()].map(pubApproval) })

function addLine(s, line) {
  s.lines.push(line)
  if (s.lines.length > MAX_LINES) s.lines.splice(0, s.lines.length - MAX_LINES)
  s.updatedAt = Date.now()
}

function applyHook(p) {
  if (typeof p?.session_id !== 'string') return false
  let s = sessions.get(p.session_id)
  if (!s) {
    s = { id: p.session_id, name: `${basename(p.cwd ?? '') || 'session'} ${p.session_id.slice(0, 4)}`, status: 'idle', updatedAt: 0, lines: [] }
    sessions.set(s.id, s)
  }
  if (typeof p.cwd === 'string') s.cwd = p.cwd
  const { status, line } = summarize(p)
  if (status) s.status = status
  if (status === 'ended') { s.child = null; s.running = false } // its window/tab was closed
  addLine(s, line)
  act('hook', true, `${p.hook_event_name ?? '?'} · ${s.name}`)

  if (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.values()].filter(x => !x.running).sort((a, b) => a.updatedAt - b.updatedAt)[0]
    if (oldest) sessions.delete(oldest.id)
    broadcast(snapshot())
  } else {
    pushSession(s)
  }
  return true
}

// Runs Claude Code in a visible terminal window on the PC (interactive, so Remote Control / claude.ai/code see it).
// One window per session, owned by the relay: a new instruction closes our idle window and resumes in a fresh one.
// CTV_REMOTE_RUN=1 sends its tool approvals to the phone/glasses.
// shortcut: prompt text is put on a command line, so shell metacharacters are stripped; upgrade if a CLI stdin
// option for interactive mode appears.
const cleanPrompt = t => t.replace(/[\r\n]+/g, ' ').replace(/["%!^&|<>`$';]/g, '').trim()

// Has Claude Code saved a conversation for this id? (local install only; WSL installs live elsewhere)
function hasTranscript(id) {
  if (VIA_WSL) return true
  const root = join(homedir(), '.claude', 'projects')
  try { return readdirSync(root).some(d => existsSync(join(root, d, `${id}.jsonl`))) } catch { return false }
}

// Windows Terminal installed (default on Windows 11)? Then sessions open as tabs of one window.
const HAS_WT = process.platform === 'win32' && process.env.CTV_TABS !== '0' && spawnSync('where', ['wt.exe'], { stdio: 'ignore' }).status === 0

function openWindow(s, text = '') {
  const prompt = cleanPrompt(text)
  const args = [hasTranscript(s.id) ? '--resume' : '--session-id', s.id, ...(prompt ? [prompt] : [])]
  const env = { ...process.env, CTV_REMOTE_RUN: '1', WSLENV: [process.env.WSLENV, 'CTV_REMOTE_RUN'].filter(Boolean).join(':') }
  let child
  if (process.platform === 'win32') {
    // cmd window (detached = its own console). The script is ASCII only: the prompt travels in an environment
    // variable, which Windows keeps as Unicode, so Korean reaches Claude intact. Metacharacters are already stripped.
    const bat = join(tmpdir(), `ctv-${s.id}.cmd`)
    const claude = `${CLAUDE_BIN} ${args.slice(0, 2).join(' ')}${prompt ? ' "%CTV_PROMPT%"' : ''}`
    const run = VIA_WSL ? `wsl.exe --cd "%CTV_CWD%" -- ${claude}` : `cd /d "%CTV_CWD%"\r\n${claude}`
    writeFileSync(bat, `@echo off\r\nchcp 65001 >nul\r\ntitle ${s.name.replace(/[^\w .-]/g, '')}\r\n${run}\r\n`)
    const benv = { ...env, CTV_PROMPT: prompt, CTV_CWD: s.cwd }
    // Windows Terminal: every session is a tab in one "VoiceDeck" window. wt returns at once, so the tab
    // is tracked by session id (closeWindow kills by command line) instead of by this child process.
    if (HAS_WT) {
      spawn('wt.exe', ['-w', 'VoiceDeck', 'new-tab', '--title', s.name, 'cmd.exe', '/c', bat], { env: benv, detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
      child = null
    } else child = spawn('cmd.exe', ['/c', bat], { env: benv, detached: true, stdio: 'ignore' })
  } else if (process.env.WSL_DISTRO_NAME) {
    child = spawn('cmd.exe', ['/c', 'start', '/wait', 'Claude', 'wsl.exe', '--cd', s.cwd, '--', CLAUDE_BIN, ...args], { env, stdio: 'ignore' })
  } else {
    child = spawn('x-terminal-emulator', ['-e', CLAUDE_BIN, ...args], { cwd: s.cwd, env, stdio: 'ignore' })
  }
  s.child = child ?? { tab: true }
  s.running = true
  if (child) child.on('error', e => { s.child = null; s.running = false; act('window', false, `${s.name}: ${e.message}`); addLine(s, `! could not open a terminal: ${e.message}`.slice(0, 120)); pushSession(s) })
  if (child) child.on('close', () => { if (s.child === child) { s.child = null; s.running = false; pushSession(s) } })
  addLine(s, prompt ? `~ opened on PC: ${prompt}`.slice(0, 120) : '~ opened on PC')
  act('window', true, `${s.name} opened${prompt ? ` · "${prompt.slice(0, 24)}${prompt.length > 24 ? '…' : ''}"` : ''}`)
  pushSession(s)
}

// Closes our window for this session (whole process tree) and denies its pending approvals.
function closeWindow(s) {
  if (!s.child) return false
  const child = s.child
  s.child = null
  s.running = false
  if (child.tab) { // our tab's processes all carry the session id on their command line (ctv-<id>.cmd, claude --resume <id>)
    const ps = `Get-CimInstance Win32_Process | ? { $_.CommandLine -like '*${s.id}*' -and $_.ProcessId -ne $PID } | % { Stop-Process -Id $_.ProcessId -Force }`
    spawn('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'ignore' }).on('error', () => {})
  } else if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else child.kill()
  for (const a of [...approvals.values()]) if (a.sessionId === s.id) a.resolve('deny')
  return true
}

function newSession(text = '') {
  const id = randomUUID()
  const s = { id, name: `${basename(WORK_DIR) || 'session'} ${id.slice(0, 4)}`, status: 'idle', updatedAt: Date.now(), lines: [], cwd: WORK_DIR }
  sessions.set(id, s)
  pushSession(s) // show it right away, before its window reports in
  openWindow(s, text)
  return id
}

function waitForApproval(req, info) {
  return new Promise(resolve => {
    const id = randomUUID()
    const done = decision => {
      if (!approvals.delete(id)) return
      clearTimeout(timer)
      pushApprovals()
      act('approval', true, `${info.tool}: ${decision}`)
      resolve(decision)
    }
    const timer = setTimeout(() => done('deny'), APPROVAL_TIMEOUT_MS)
    approvals.set(id, { id, ...info, createdAt: Date.now(), resolve: done })
    req.on('close', () => done('deny')) // hook gave up (Claude Code timeout)
    pushApprovals()
  })
}

async function probeStt() {
  let ok = false
  try { ok = (await fetch(`${WHISPER_URL}/health`, { signal: AbortSignal.timeout(1500) })).ok } catch {}
  if (ok !== sttReady) {
    sttReady = ok
    act('stt', ok, ok ? 'voice server ready' : 'voice server stopped')
    broadcast({ type: 'caps', caps: caps() })
  }
}
probeStt(); setInterval(probeStt, 10_000) // model load takes ~1 min after start

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end()
  const role = roleOf(req, url)
  if (!role) return send(res, 401, { error: 'unauthorized' })
  const route = `${req.method} ${url.pathname}`
  const device = String(req.headers['x-ctv-device'] ?? '') // set by the bridge: which registered device asked
  if (device) touch(device)
  // Polls (status page / manager window: GET /status, /devices every few s) are logged only when they fail.
  const quiet = req.method === 'GET' || route === 'POST /hook' || route === 'POST /approval' || route === 'POST /status'
  res.on('finish', () => { if (!quiet || res.statusCode >= 400) act('request', res.statusCode < 400, `${url.pathname} → ${res.statusCode}`) })

  try {
    if (route === 'GET /events') {
      res.writeHead(200, { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
      res.write(`data: ${JSON.stringify(snapshot())}\n\n`)
      clients.add(res)
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
      req.on('close', () => { clearInterval(ping); clients.delete(res) })
      return
    }

    if (route === 'POST /hook') {
      let payload
      try { payload = JSON.parse(await readBody(req, MAX_BODY)) } catch { return send(res, 400, { error: 'bad json' }) }
      return send(res, applyHook(payload) ? 200 : 400, { ok: true })
    }

    if (route === 'POST /devices/pair') { // new device with a one-time pairing secret (the secret is the credential)
      const r = pair(JSON.parse(await readBody(req, MAX_BODY)))
      act('device', !r.error, r.error ?? 'device registered')
      if (!r.error) bridge?.devices(publicKeys())
      return send(res, r.error ? 403 : 200, r)
    }

    // Everything below changes things on this PC: control token + remote switch required.
    if (role !== 'control') return send(res, 403, { error: 'control token required' })

    // Registered devices: any registered device (or this PC) may list, remove, or invite another one.
    if (route === 'POST /devices') return send(res, 200, { devices: listDevices(device) })
    if (route === 'POST /devices/remove') {
      const id = str(JSON.parse(await readBody(req, MAX_BODY)).id, 64)
      if (!removeDevice(id)) return send(res, 404, { error: 'no such device' })
      act('device', true, `device removed${id === device ? ' (itself)' : ''}`)
      bridge?.devices(publicKeys()) // the Worker drops its connections at once
      return send(res, 200, { ok: true })
    }
    if (route === 'POST /pairing/new') {
      const b = JSON.parse(String(await readBody(req, MAX_BODY)) || '{}')
      return send(res, 200, newPairing(b.long === true ? 30 * 60_000 : 10 * 60_000))
    }

    if (route === 'POST /status') return send(res, 200, status())
    // Full conversations from Claude Code's transcripts (status page). Control token only, read-only.
    if (route === 'POST /history') return send(res, 200, { sessions: VIA_WSL ? [] : listSessions() })
    if (route === 'POST /history/session') {
      const r = readSession(str(JSON.parse(await readBody(req, MAX_BODY)).id, 64))
      return r ? send(res, 200, r) : send(res, 404, { error: 'conversation not found' })
    }

    if (route === 'POST /remote') { // app switch: allow phone/glasses instructions
      const b = JSON.parse(await readBody(req, MAX_BODY))
      remoteOn = b.on === true
      setEnv('CTV_REMOTE_CONTROL', remoteOn ? '1' : '0')
      if (remoteOn) await probeStt()
      broadcast({ type: 'caps', caps: caps() })
      return send(res, 200, { remote: remoteOn })
    }

    if (!remoteOn) return send(res, 403, { error: '앱에서 "휴대폰·안경 지시 허용"을 켜세요' })

    if (route === 'POST /cancel') {
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const s = sessions.get(b.sessionId)
      if (!s) return send(res, 404, { error: 'unknown session' })
      if (!closeWindow(s)) return send(res, 409, { error: 'only windows opened from phone/glasses can be cancelled' })
      s.status = 'done'; addLine(s, '■ cancelled: window closed'); pushSession(s)
      return send(res, 200, { ok: true })
    }

    if (route === 'POST /new') { // new session in the work folder
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const text = str(b.text, MAX_PROMPT).trim()
      if (!VIA_WSL && !existsSync(WORK_DIR)) return send(res, 409, { error: `work folder not found: ${WORK_DIR} (set CTV_WORK_DIR in server/.env)` })
      return send(res, 202, { ok: true, id: newSession(text) })
    }

    if (route === 'POST /open') { // open a past session in a PC terminal window (no instruction)
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const s = sessions.get(b.sessionId)
      if (!s || !/^[\w-]{8,64}$/.test(s.id)) return send(res, 404, { error: 'unknown session' })
      if (!s.cwd || (!VIA_WSL && !existsSync(s.cwd))) return send(res, 409, { error: 'session folder not found on this PC' })
      if (!s.child) openWindow(s)
      return send(res, 200, { ok: true })
    }

    if (route === 'POST /prompt') {
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const s = sessions.get(b.sessionId)
      const text = str(b.text, MAX_PROMPT).trim()
      if (!s || !/^[\w-]{8,64}$/.test(s.id)) return send(res, 404, { error: 'unknown session' })
      if (!s.cwd || (!VIA_WSL && !existsSync(s.cwd))) return send(res, 409, { error: 'session folder not found on this PC' })
      // Busy only while Claude works or a permission prompt is open in the PC window.
      if (s.status === 'working') return send(res, 409, { error: 'Claude is still working on this session' })
      if (s.status === 'waiting') return send(res, 409, { error: 'Claude is asking for permission in the PC window: answer it there first' })
      closeWindow(s) // our idle window: continue in a fresh one with the instruction
      openWindow(s, text)
      return send(res, 202, { ok: true })
    }

    if (route === 'POST /approval') { // from hook.mjs; long-polls until the user decides
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const decision = await waitForApproval(req, {
        sessionId: str(b.sessionId, 64), tool: str(b.tool, 64), summary: str(b.summary, 300),
      })
      if (!res.destroyed) send(res, 200, { decision })
      return
    }

    if (route === 'POST /approval/decide') {
      const b = JSON.parse(await readBody(req, MAX_BODY))
      const a = approvals.get(b.id)
      if (!a) return send(res, 404, { error: 'no such approval (expired?)' })
      a.resolve(b.allow === true ? 'allow' : 'deny')
      return send(res, 200, { ok: true })
    }

    if (route === 'POST /transcribe') {
      if (!sttReady) return send(res, 503, { error: 'speech-to-text not set up (see server/whisper)' })
      const audio = await readBody(req, MAX_AUDIO)
      const r = await fetch(`${WHISPER_URL}/transcribe`, { method: 'POST', body: audio, signal: AbortSignal.timeout(120_000) })
      if (!r.ok) act('stt', false, `transcription failed (${r.status})`)
      return send(res, r.ok ? 200 : 502, r.ok ? await r.json() : { error: 'transcription failed' })
    }
  } catch (e) {
    act('request', false, `${url.pathname}: ${e.message}`)
    return send(res, 400, { error: e.message === 'too large' ? 'body too large' : 'bad request' })
  }

  send(res, 404, { error: 'not found' })
}).listen(PORT, () => { // all interfaces: WSL hooks may reach a Windows relay via the host IP
  console.log(`relay on :${PORT} (remote control ${remoteOn ? 'ON' : 'off'})`)
  // One Claude Code window at startup, so a session is ready for the phone/glasses (CTV_AUTO_CLAUDE=0 turns it off).
  if (process.env.CTV_AUTO_CLAUDE !== '0' && (VIA_WSL || existsSync(WORK_DIR))) newSession()
  const { CTV_WORKER_URL: workerUrl, CTV_AGENT_SECRET: secret } = process.env
  if (!workerUrl || !secret) return console.log(`cloud relay not set up — run: ${PACKAGED ? 'ctv deploy' : 'node worker/deploy.mjs'}`)
  bridge = startBridge({ workerUrl, secret, viewToken: VIEW_TOKEN, controlToken: CONTROL_TOKEN, port: PORT, snapshot, act, devices: publicKeys })
})
