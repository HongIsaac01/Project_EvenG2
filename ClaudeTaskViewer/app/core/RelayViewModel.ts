import { type RelayConnection, connectRelay, toBase64 } from './relayClient'
import { type Approval, type Caps, type ConnState, type Session, byRecent } from './session'
import type { Storage } from './storage'
import type { Pairing } from './pairing'
import { type Device, newKey, signedQuery } from './device'
import { Observable } from './observable'
import { t } from './i18n'

export interface RelayState {
  url: string // the user's Worker, from the pairing QR
  device: Device | null // this app's registration on the PC (null = not paired)
  conn: ConnState
  caps: Caps
  sessions: Session[] // newest first
  approvals: Approval[] // pending tool approvals, oldest first
  notice?: string
}

// Shared state for every screen: relay connection, sessions, approvals, and control actions.
export class RelayViewModel extends Observable<RelayState> {
  private conn: RelayConnection | null = null
  private saveTimer = 0
  private storage: Storage

  // url: saved from the pairing QR.
  constructor(storage: Storage, initial: Pick<RelayState, 'device' | 'sessions' | 'url'>) {
    super({ ...initial, sessions: byRecent(initial.sessions), approvals: [], caps: { remote: false, stt: false }, conn: 'off' })
    this.storage = storage
  }

  // Remote actions need a registered device AND the relay switch.
  get canControl() { return !!this.state.device && this.state.caps.remote }

  start() {
    if (this.state.device && this.state.url) this.connect(this.state.device, this.state.url)
  }

  private connect(device: Device, url: string) {
    this.set({ device, url, notice: t('연결하는 중…', 'Connecting…') })
    this.storage.saveRelay(device, url)
    this.conn?.close()
    this.conn = connectRelay(url, () => signedQuery(device), {
      sessions: update => {
        this.set({ sessions: byRecent(update(this.state.sessions)) })
        clearTimeout(this.saveTimer)
        this.saveTimer = window.setTimeout(() => this.storage.saveSessions(this.state.sessions), 1000)
      },
      approvals: approvals => this.set({ approvals }),
      caps: caps => this.set({ caps }),
      state: conn => this.set(conn === 'connected' && this.state.notice === t('연결하는 중…', 'Connecting…') ? { conn, notice: undefined } : { conn }),
      pcOnline: online => this.set({ notice: online ? undefined : t('PC가 꺼져 있거나 서버가 실행 중이 아니에요. PC에서 VoiceDeck을 켜세요.', 'The PC is off or the server is not running. Start VoiceDeck on the PC.') }),
      removed: () => { this.disconnect(); this.set({ notice: t('이 기기는 등록이 해제됐어요. PC의 새 QR로 다시 연결하세요.', 'This device was removed. Pair again with a new QR from the PC.') }) },
    })
  }

  disconnect() {
    this.conn?.close()
    this.conn = null
    this.storage.saveRelay(null, this.state.url)
    this.set({ device: null, conn: 'off', approvals: [], caps: { remote: false, stt: false }, notice: undefined })
  }

  applyPairing(result: Pairing | 'cancel' | 'invalid') {
    if (result === 'cancel') return
    if (result === 'invalid') {
      this.set({ notice: t('QR을 읽지 못했어요. PC 브라우저에 열린 QR이 화면에 꽉 차게 다시 찍어주세요.', "Couldn't read the QR. Take the photo again with the QR filling the screen.") })
      return
    }
    void this.pair(result)
  }

  // Register this app on the PC with the QR's one-time secret, then connect as that device.
  private async pair({ secret, url }: Pairing) {
    this.conn?.close()
    this.set({ notice: t('이 기기를 등록하는 중…', 'Registering this device…') })
    const { key, pub } = await newKey()
    const anon = await new Promise<RelayConnection | null>(resolve => {
      const c = connectRelay(url, async () => 'pair=1', {
        sessions: () => {}, approvals: () => {}, caps: () => {},
        state: s => { if (s === 'connected') resolve(c) },
        pcOnline: online => { if (!online) { c.close(); resolve(null) } },
      })
      window.setTimeout(() => { c.close(); resolve(null) }, 15_000)
    })
    if (!anon) return this.set({ notice: t('PC에 연결하지 못했어요. PC에서 VoiceDeck이 켜져 있는지 확인하세요.', "Couldn't reach the PC. Check that VoiceDeck is running on it.") })
    try {
      const r = await anon.call('/devices/pair', { secret, pub, name: 'Even 앱', kind: 'app' })
      this.connect({ id: r.id, key }, url)
    } catch (e) {
      this.set({ notice: t(`등록하지 못했어요: ${(e as Error).message}`, `Could not register: ${(e as Error).message}`) })
    } finally { anon.close() }
  }

  notify(notice: string | undefined) { this.set({ notice }) }

  async sendPrompt(sessionId: string, text: string): Promise<boolean> {
    return this.call('/prompt', { sessionId, text })
  }

  // App switch for phone/glasses instructions; the PC broadcasts the new caps back.
  async setRemote(on: boolean): Promise<boolean> {
    return this.call('/remote', { on })
  }

  // New Claude session in the PC work folder (CTV_WORK_DIR).
  // Resolves to the new session id (null on failure).
  async newSession(text: string): Promise<string | null> {
    try {
      if (!this.conn) throw new Error(t('서버에 연결되지 않았어요', 'Not connected to the server'))
      return (await this.conn.call('/new', { text }))?.id ?? null
    } catch (e) {
      this.notify(t(`요청 실패: ${(e as Error).message}`, `Request failed: ${(e as Error).message}`))
      return null
    }
  }

  // Open this session in a terminal window on the PC (shows up in claude.ai/code with Remote Control).
  openOnPc(sessionId: string): Promise<boolean> { return this.call('/open', { sessionId }) }

  cancel(sessionId: string): Promise<boolean> { return this.call('/cancel', { sessionId }) }

  async decide(id: string, allow: boolean): Promise<boolean> {
    // Optimistic: hide it now; the relay broadcasts the real list right after.
    this.set({ approvals: this.state.approvals.filter(a => a.id !== id) })
    return this.call('/approval/decide', { id, allow })
  }

  async transcribe(pcm: Uint8Array): Promise<string | null> {
    try {
      if (!this.conn) throw new Error(t('서버에 연결되지 않았어요', 'Not connected to the server'))
      const r = await this.conn.call('/transcribe', toBase64(pcm), 120_000) // model load can be slow
      return typeof r.text === 'string' ? r.text : ''
    } catch (e) {
      this.notify(t(`음성 인식 실패: ${(e as Error).message}`, `Voice input failed: ${(e as Error).message}`))
      return null
    }
  }

  // Long recordings arrive in 30 s parts (see recorder): null if any part failed, else the texts joined.
  async joinParts(parts: Promise<string | null>[]): Promise<string | null> {
    const texts = await Promise.all(parts)
    return texts.includes(null) ? null : texts.filter(Boolean).join(' ')
  }

  private async call(path: string, body: unknown): Promise<boolean> {
    try {
      if (!this.conn) throw new Error(t('서버에 연결되지 않았어요', 'Not connected to the server'))
      await this.conn.call(path, body)
      return true
    } catch (e) {
      this.notify(t(`요청 실패: ${(e as Error).message}`, `Request failed: ${(e as Error).message}`))
      return false
    }
  }
}
