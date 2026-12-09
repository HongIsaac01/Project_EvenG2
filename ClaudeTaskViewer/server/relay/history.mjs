// Past Claude Code conversations, read on demand from Claude Code's own transcripts
// (~/.claude/projects/<folder>/<session id>.jsonl). Nothing is copied or stored elsewhere.
import { existsSync, openSync, readFileSync, readSync, closeSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

const ROOT = join(homedir(), '.claude', 'projects')
const ID = /^[\w-]{8,64}$/
const MAX_MESSAGES = 200 // newest kept; one reply over the Worker WebSocket stays well under its 1 MB limit
const MAX_TEXT = 2000

const files = () => {
  const out = []
  try {
    for (const d of readdirSync(ROOT)) {
      let names = []
      try { names = readdirSync(join(ROOT, d)) } catch { continue }
      for (const n of names) if (n.endsWith('.jsonl') && ID.test(n.slice(0, -6))) out.push(join(ROOT, d, n))
    }
  } catch {}
  return out
}

// One transcript line -> a chat message, or null (tool results, meta lines, empty text).
export function toMessage(line) {
  let m
  try { m = JSON.parse(line) } catch { return null }
  if (m.isMeta || (m.type !== 'user' && m.type !== 'assistant')) return null
  const c = m.message?.content
  const parts = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : []
  if (m.type === 'user' && parts.some(p => p.type === 'tool_result')) return null
  const text = parts.map(p => p.type === 'text' ? p.text : p.type === 'tool_use' ? `[${p.name}]` : '').filter(Boolean).join('\n')
    .replace(/<(ide_\w+|system-reminder)>[\s\S]*?<\/\1>/g, '').trim() // editor context, not what you typed
  if (!text || (m.type === 'user' && /^<(command|local-command|system)/.test(text))) return null
  return { role: m.type, text: text.slice(0, MAX_TEXT), at: Date.parse(m.timestamp) || 0, cwd: m.cwd }
}

function firstPrompt(file) {
  const buf = Buffer.alloc(65536)
  const fd = openSync(file, 'r')
  const n = readSync(fd, buf, 0, buf.length, 0)
  closeSync(fd)
  for (const line of buf.toString('utf8', 0, n).split('\n')) {
    const m = toMessage(line)
    if (m?.role === 'user') return m
  }
  return null
}

export function listSessions(limit = 40) {
  return files().map(f => ({ f, t: statSync(f).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, limit).map(({ f, t }) => {
    let first = null
    try { first = firstPrompt(f) } catch {}
    return { id: basename(f, '.jsonl'), updatedAt: t, title: first?.text.slice(0, 80) ?? '', cwd: first?.cwd ?? '' }
  })
}

export function readSession(id) {
  if (!ID.test(id)) return null
  const file = files().find(f => f.endsWith(`${id}.jsonl`))
  if (!file || !existsSync(file)) return null
  const messages = readFileSync(file, 'utf8').split('\n').map(toMessage).filter(Boolean)
  return { id, messages: messages.slice(-MAX_MESSAGES), total: messages.length }
}
