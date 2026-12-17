import type { Approval, Caps, ConnState, Session } from './session'
import { t } from './i18n'

export interface RelayHandlers {
  sessions: (update: (prev: Session[]) => Session[]) => void
  approvals: (list: Approval[]) => void
  caps: (caps: Caps) => void
  state: (s: ConnState) => void
  pcOnline: (online: boolean) => void
  removed?: () => void
}

export interface RelayConnection {
  close(): void
  call(path: string, body: unknown, timeoutMs?: number): Promise<any>
}

// WebSocket to your cloud relay (server/worker). Reconnects with backoff; the PC re-sends
// a full snapshot on every (re)connect, so state self-heals after Android suspends the WebView.
// query: auth for each (re)connect, e.g. a fresh device signature, or 'pair=1' before registration.
export function connectRelay(url: string, query: () => Promise<string>, on: RelayHandlers): RelayConnection {
  const wsBase = `${url.replace(/^http/, 'ws').replace(/\/$/, '')}/ws?`
  const pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: number }>()
  let ws: WebSocket | null = null
  let closed = false
  let retry = 1000
  let ping = 0
  let seq = 0

  const failAll = (msg: string) => {
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(msg)) }
    pending.clear()
  }

  function handle(msg: any) {
    if (msg.type === 'snapshot') {
      on.pcOnline(true)
      on.sessions(() => msg.sessions)
      on.approvals(msg.approvals ?? [])
      on.caps(msg.caps ?? { remote: false, stt: false })
    }
    if (msg.type === 'session') on.sessions(prev => [msg.session, ...prev.filter(s => s.id !== msg.session.id)])
    if (msg.type === 'approvals') on.approvals(msg.approvals)
    if (msg.type === 'caps') on.caps(msg.caps)
    if (msg.type === 'agent') on.pcOnline(!!msg.online)
    if (msg.type === 'reply') {
      const p = pending.get(String(msg.reqId))
      if (!p) return
      pending.delete(String(msg.reqId))
      clearTimeout(p.timer)
      if (msg.status >= 200 && msg.status < 300) p.resolve(msg.body ?? {})
      else p.reject(new Error(msg.body?.error || `HTTP ${msg.status}`))
    }
  }

  async function open(first: boolean) {
    on.state(first ? 'connecting' : 'reconnecting')
    let q: string
    try { q = await query() } catch { return on.state('reconnecting') }
    if (closed) return
    ws = new WebSocket(wsBase + q)
    ws.onopen = () => {
      retry = 1000
      on.state('connected')
      ping = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('ping'), 30_000)
    }
    ws.onmessage = e => {
      if (e.data === 'pong') return
      try { handle(JSON.parse(e.data)) } catch {}
    }
    ws.onclose = e => {
      clearInterval(ping)
      failAll(t('연결이 끊겼어요', 'Connection lost'))
      if (closed) return
      if (e.code === 4001) return on.removed?.() // this device was removed on the PC / status page // replaced or closed on purpose: must not touch the new connection's state
      on.state('reconnecting')
      window.setTimeout(() => !closed && open(false), retry)
      retry = Math.min(retry * 2, 30_000)
    }
  }
  open(true)

  return {
    close() { closed = true; ws?.close() },
    call(path, body, timeoutMs = 30_000) {
      return new Promise((resolve, reject) => {
        if (ws?.readyState !== WebSocket.OPEN) return reject(new Error(t('서버에 연결되지 않았어요', 'Not connected to the server')))
        const reqId = String(++seq)
        const timer = window.setTimeout(() => { pending.delete(reqId); reject(new Error(t('PC에서 응답이 없어요', 'No response from the PC'))) }, timeoutMs)
        pending.set(reqId, { resolve, reject, timer })
        ws.send(JSON.stringify({ type: 'call', reqId, path, body }))
      })
    },
  }
}

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
