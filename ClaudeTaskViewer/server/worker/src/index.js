// Cloud relay between your PC (agent) and your phone(s), on your own Cloudflare account.
// One Durable Object holds every WebSocket via the Hibernation API, so it is not billed
// for duration while idle (no setTimeout/setInterval/outgoing connections here on purpose).
//
//   PC   --wss /agent?secret=AGENT_SECRET-->  Relay  <--wss /ws?device=ID&ts=MS&sig=SIG--  phone / browser
//                                                  <--wss /ws?pair=1 (may only call /devices/pair)--
//
// Registered devices sign "voicedeck:<id>:<ts>" with their own P-256 key; the PC sends the list of
// public keys after connecting. The relay stores nothing else: sessions and approvals live on the PC.
import { DurableObject } from 'cloudflare:workers'
import { PAGE } from './page.js'

const enc = new TextEncoder()
const MAX_SKEW_MS = 120_000 // signed connect URL is valid this long
const b64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
async function verify(pub, sig, msg) {
  try {
    const key = await crypto.subtle.importKey('jwk', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64url(sig), enc.encode(msg))
  } catch { return false }
}
function equal(a, b) { // constant-time for equal-length strings
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let x = 0
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return x === 0
}
const json = (ws, o) => { try { ws.send(JSON.stringify(o)) } catch {} }

export class Relay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    // Keepalive answered by the runtime without waking the object (not billed).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  agent(except) { return this.ctx.getWebSockets('agent').find(w => w !== except && w.readyState === WebSocket.OPEN) }
  phones() { return this.ctx.getWebSockets('phone') }

  async fetch(req) {
    const url = new URL(req.url)
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 })

    let tags, attachment
    if (url.pathname === '/agent') {
      if (!this.env.AGENT_SECRET || !equal(url.searchParams.get('secret') ?? '', this.env.AGENT_SECRET)) {
        return new Response('unauthorized', { status: 401 })
      }
      for (const old of this.ctx.getWebSockets('agent')) old.close(4000, 'replaced by a new PC connection')
      tags = ['agent']
      attachment = { role: 'agent' }
    } else if (url.pathname === '/ws') {
      const id = crypto.randomUUID()
      if (url.searchParams.get('pair') === '1') { // unregistered: can only redeem a one-time pairing secret
        tags = ['pair', id]
        attachment = { role: 'pair', id }
      } else {
        const device = await this.deviceOf(url.searchParams)
        if (!device) return new Response('unauthorized', { status: 401 })
        tags = ['phone', id, 'dev:' + device]
        attachment = { role: 'control', id, device }
      }
    } else {
      return new Response('not found', { status: 404 })
    }

    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server, tags)
    server.serializeAttachment(attachment)

    if (attachment.role === 'pair') {
      json(server, { type: 'agent', online: !!this.agent() })
    } else if (attachment.role === 'agent') {
      for (const p of this.phones()) json(p, { type: 'agent', online: true })
    } else {
      const agent = this.agent()
      if (agent) { json(agent, { type: 'hello', phone: attachment.id }); this.countPhones() } // PC answers with a snapshot
      else json(server, { type: 'agent', online: false })
    }
    return new Response(null, { status: 101, webSocket: client })
  }

  countPhones() {
    const agent = this.agent()
    if (agent) json(agent, { type: 'phones', count: this.phones().filter(p => p.readyState === WebSocket.OPEN).length })
  }

  async deviceOf(q) {
    const id = q.get('device') ?? '', ts = Number(q.get('ts')), sig = q.get('sig') ?? ''
    if (!id || !sig || !(Math.abs(Date.now() - ts) < MAX_SKEW_MS)) return null
    const d = ((await this.ctx.storage.get('devices')) ?? []).find(x => equal(x.id, id))
    return d && await verify(d.pub, sig, `voicedeck:${id}:${ts}`) ? id : null
  }

  async webSocketMessage(ws, raw) {
    let m
    try { m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)) } catch { return }
    const me = ws.deserializeAttachment() ?? {}

    if (me.role === 'agent') {
      if (m.type === 'devices') { // the PC's registered devices; removed ones are cut off at once
        const list = (Array.isArray(m.list) ? m.list : []).map(d => ({ id: String(d.id), pub: d.pub }))
        await this.ctx.storage.put('devices', list)
        const ok = new Set(list.map(d => d.id))
        for (const p of this.phones()) {
          const a = p.deserializeAttachment()
          if (a?.device && !ok.has(a.device)) p.close(4001, 'device removed')
        }
        return
      }
      const targets = m.to === 'phones' ? this.phones() : this.ctx.getWebSockets(String(m.to))
      const data = JSON.stringify(m.data)
      for (const t of targets) { try { t.send(data) } catch {} }
      return
    }

    // Phone -> PC request; the PC re-checks the role with its own tokens.
    if (m.type === 'call') {
      const agent = this.agent()
      if (!agent) return json(ws, { type: 'reply', reqId: m.reqId, status: 503, body: { error: 'PC가 꺼져 있거나 연결되지 않았어요' } })
      if (me.role === 'pair' && m.path !== '/devices/pair') return json(ws, { type: 'reply', reqId: m.reqId, status: 403, body: { error: 'register this device first' } })
      json(agent, { type: 'call', phone: me.id, role: me.role, device: me.device, reqId: m.reqId, path: m.path, body: m.body })
    }
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(code, reason) } catch {}
    if (ws.deserializeAttachment()?.role === 'agent' && !this.agent(ws)) {
      for (const p of this.phones()) json(p, { type: 'agent', online: false })
    } else this.countPhones()
  }

  async webSocketError(ws) { await this.webSocketClose(ws, 1011, 'error') }
}

export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url)
    // Public usage guide; the status part needs the control token in the URL #hash (never sent to the server).
    if (pathname === '/') return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src https://cdn.jsdelivr.net; connect-src 'self'" } })
    return env.RELAY.get(env.RELAY.idFromName('main')).fetch(req)
  },
}
