// Claude Code hook: forwards the hook JSON (stdin) to the relay.
// Cross-platform (Linux/macOS/Windows/WSL) — no curl or shell vars needed.
// Normal sessions: never blocks or fails Claude Code, all errors are swallowed.
// Remote runs (CTV_REMOTE_RUN=1, set by the relay): PreToolUse decides allow/deny —
// safe tools auto-allowed, everything else waits for a tap on the glasses/phone. Fails closed (deny).
import { readFileSync } from 'node:fs'
import { loadEnv } from './env.mjs'
import { GLASSES_RULES, glassesViolation, summarize } from './summarize.mjs'

loadEnv()
const token = process.env.CTV_TOKEN
const controlToken = process.env.CTV_CONTROL_TOKEN
const AUTO_ALLOW = new Set((process.env.CTV_AUTO_ALLOW || 'Read,Glob,Grep,LS,Edit,MultiEdit,Write,NotebookEdit,TodoWrite').split(',').map(t => t.trim()).filter(Boolean))
const APPROVAL_WAIT_MS = Number(process.env.CTV_APPROVAL_TIMEOUT_S ?? 240) * 1000 + 5000
const port = process.env.PORT || 8788

// WSL (NAT mode) can't reach a relay on Windows via localhost; try the Windows host (default gateway) too.
function wslWindowsHost() {
  try {
    if (!/microsoft/i.test(readFileSync('/proc/version', 'utf8'))) return null
    const row = readFileSync('/proc/net/route', 'utf8').split('\n').find(l => l.split('\t')[1] === '00000000')
    const hex = row?.split('\t')[2]
    return hex ? hex.match(/../g).reverse().map(h => parseInt(h, 16)).join('.') : null
  } catch { return null }
}

const bases = process.env.CTV_RELAY_URL
  ? [process.env.CTV_RELAY_URL]
  : [`http://localhost:${port}`, ...(wslWindowsHost() ? [`http://${wslWindowsHost()}:${port}`] : [])]

let body = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', c => { body += c })
async function post(path, tok, payload, timeoutMs) {
  for (const base of bases) {
    try {
      const r = await fetch(base.replace(/\/$/, '') + path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: payload,
        signal: AbortSignal.timeout(timeoutMs),
      })
      return r
    } catch {}
  }
  return null
}

const decide = (permissionDecision, reason) => process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason: reason },
}))

async function approve(p) {
  if (AUTO_ALLOW.has(p.tool_name)) return decide('allow', 'auto-allowed by VoiceDeck')
  if (!controlToken) return decide('deny', 'Remote approval unavailable (no control token)')
  const r = await post('/approval', controlToken, JSON.stringify({
    sessionId: p.session_id, tool: p.tool_name, summary: summarize(p).line,
  }), APPROVAL_WAIT_MS)
  const decision = r?.ok ? (await r.json()).decision : 'deny'
  decide(decision === 'allow' ? 'allow' : 'deny', decision === 'allow' ? 'Approved on glasses' : 'Denied (or no answer) on glasses')
}

// Claude's last reply text, for the Stop line on the glasses. Newer Claude Code sends it as
// last_assistant_message; otherwise read the newest assistant text from the transcript (JSONL).
function withReply(raw) {
  let p
  try { p = JSON.parse(raw) } catch { return raw }
  if (p.hook_event_name !== 'Stop') return raw
  if (p.last_assistant_message) return JSON.stringify({ ...p, last_assistant_message: String(p.last_assistant_message).slice(0, 3000) })
  if (!p.transcript_path) return raw
  try {
    const lines = readFileSync(p.transcript_path, 'utf8').trimEnd().split('\n')
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 200; i--) {
      const m = JSON.parse(lines[i])
      if (m.type !== 'assistant') continue
      const c = m.message?.content
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text).join(' ') : ''
      if (text.trim()) return JSON.stringify({ ...p, last_assistant_message: text.slice(0, 3000) })
    }
  } catch {}
  return raw
}

process.stdin.on('end', async () => {
  if (token) await post('/hook', token, withReply(body), 1000)
  if (process.env.CTV_REMOTE_RUN !== '1') return
  let p
  try { p = JSON.parse(body) } catch { return decide('deny', 'Unreadable hook input') }
  if (p.hook_event_name === 'PreToolUse') await approve(p)
  // Remote runs answer for the glasses: rules as system context, and one rewrite if a reply breaks them.
  if (p.hook_event_name === 'UserPromptSubmit') process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: GLASSES_RULES } }))
  if (p.hook_event_name === 'Stop' && !p.stop_hook_active && glassesViolation(JSON.parse(withReply(body)).last_assistant_message)) {
    process.stdout.write(JSON.stringify({ decision: 'block', reason: `Your reply breaks the glasses display rules. Rewrite the same answer in full, following them:\n${GLASSES_RULES}` }))
  }
})
