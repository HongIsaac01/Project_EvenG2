import type { Approval, Session, Status } from '../app/core/session'
import { Observable } from '../app/core/observable'
import type { RelayViewModel } from '../app/core/RelayViewModel'
import type { Recorder } from '../app/core/recorder'

const ICON: Record<Status, string> = { idle: '○', working: '▶', waiting: '!', done: '■', ended: '·' }
// Shown on each list row next to the icon, so no separate legend is needed.
const LABEL: Record<Status, string> = { idle: 'idle', working: 'working', waiting: 'needs you', done: 'done', ended: 'closed' }
const LIST_ROWS = 4 // rows visible in the 144 px list: the firmware only moves the highlight over visible rows
const ROW_CHARS = 60 // list item limit is 64
const TEXT_LINES = 5 // lines that fit the text area (576 x 144)
const LINE_WIDTH = 45 // ~ASCII chars per line; wide (Korean) chars count double

export type Side = 'L' | 'R' | undefined // undefined: firmware did not say which temple
export type Gesture = 'tap' | 'double' | 'up' | 'down' | 'hold' | 'release'

// Every screen has the same containers at the same place (the glasses don't move containers on rebuild):
// text on top (read-only), and a short native list of actions at the bottom (the only input target).
export interface GlassesState { text: string; items: string[] }

const width = (t: string) => [...t].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0)
const linesOf = (t: string) => Math.max(1, Math.ceil(width(t) / LINE_WIDTH))

// Oldest to newest, keeping only the newest lines that fit, so the latest is at the bottom.
export function tail(lines: string[], room: number): string[] {
  const out: string[] = []
  let used = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    used += linesOf(lines[i])
    if (used > room) {
      // Always show the newest line, cut to what fits (a long Claude reply would otherwise blank the screen).
      if (!out.length) out.push(fit(lines[i], room * LINE_WIDTH))
      break
    }
    out.unshift(lines[i])
  }
  return out
}

function fit(t: string, max: number): string {
  let w = 0, i = 0
  const cs = [...t]
  for (; i < cs.length && w + (cs[i].charCodeAt(0) > 0x2e7f ? 2 : 1) <= max - 1; i++) w += cs[i].charCodeAt(0) > 0x2e7f ? 2 : 1
  return i < cs.length ? cs.slice(0, i).join('') + '…' : t
}

export function approvalScreen(a: Approval, session: string | undefined, more: number): GlassesState {
  const body = a.summary.length > 200 ? a.summary.slice(0, 199) + '…' : a.summary
  return { text: `! Allow ${a.tool}?${more ? ` (+${more})` : ''}  ${session ?? ''}\n━━━━━━━━━━━━━━━━\n${body}`, items: ['✓ Allow', '✕ Deny'] }
}

// One action row only: with a single row every swipe hits the list edge, so the firmware reports it
// (SCROLL_TOP / SCROLL_BOTTOM) and we scroll the log. Taps are told apart by temple.
const DETAIL_ROW = ['R tap: speak · R 2x: cancel · L tap: list · L swipe: scroll']

// back: how many lines up from the newest (0 = latest at the bottom).
export function detailScreen(s: Session, note = '', back = 0): GlassesState {
  // No separator line: every line goes to the log.
  const head = `[ OPEN ] ${ICON[s.status]} ${s.name}${back ? `  ▲ ${back} up` : ''}${note ? `  ${note}` : ''}`
  const log = tail(s.lines.slice(0, s.lines.length - back), TEXT_LINES - head.split('\n').length)
  return { text: `${head}\n${log.join('\n') || '(no messages yet)'}`, items: DETAIL_ROW }
}

const NEW_ROW = '+ New session'
// Open sessions first (newest first), ended ones (window closed) last.
const byLive = (a: Session, b: Session) => Number(a.status === 'ended') - Number(b.status === 'ended') || b.updatedAt - a.updatedAt

// Glasses screen: maps temple gestures to actions; knows nothing about the SDK.
// Left temple = navigation, right temple = act. When the side is unknown, the highlighted row decides.
export class GlassesViewModel extends Observable<GlassesState> {
  private view: 'list' | 'detail' = 'list'
  private page = 0 // session list page (older sessions further down)
  private back = 0 // detail log scroll: lines up from the newest
  private rowActions: (() => void)[] = [] // what each visible list row does
  private overlay: GlassesState | null = null // recording / transcribing screen
  private selectedId: string | null = null
  private sessions: Session[] = []
  private approvals: Approval[] = []
  private relay: RelayViewModel
  private exitApp: () => void
  private recorder: Recorder
  private voice = '' // status line (sending / result / hints)
  private voiceTimer = 0
  private holding = false

  constructor(relay: RelayViewModel, exitApp: () => void, recorder: Recorder) {
    super({ text: '', items: [' '] })
    this.exitApp = exitApp
    this.recorder = recorder
    this.relay = relay
    relay.subscribe(r => {
      this.sessions = r.sessions.slice().sort(byLive)
      this.approvals = r.approvals
      this.sync()
    })
  }

  private debug = '' // last raw input (event / temple), shown small on the session page to diagnose hardware
  setDebug(d: string) { this.debug = d }

  private get selected() { return this.sessions.find(s => s.id === this.selectedId) }
  private get pending() { return this.approvals.find(a => a.sessionId === this.selectedId) ?? this.approvals[0] }

  private sync() {
    const note = this.voice
    if (this.overlay) return this.set(this.overlay)
    const s = this.selected
    if (this.view === 'detail' && s) {
      const a = this.pending
      if (a) return this.set(approvalScreen(a, this.sessions.find(x => x.id === a.sessionId)?.name, this.approvals.length - 1))
      this.back = Math.min(this.back, Math.max(0, s.lines.length - 1))
      return this.set(detailScreen(s, [note, this.debug && `[${this.debug}]`].filter(Boolean).join(' '), this.back))
    }
    // The open session can be briefly missing from an update (e.g. a reconnect snapshot while the PC swaps its
    // window): stay on it instead of dropping to the list.
    if (this.view === 'detail' && this.selectedId) {
      return this.set({ text: `[ OPEN ] …\n━━━━━━━━━━━━━━━━\nUpdating session...${note ? `\n${note}` : ''}`, items: DETAIL_ROW })
    }
    this.view = 'list'
    const waiting = this.approvals.length ? `! ${this.approvals.length} approval waiting - open a session\n` : ''
    // Paged: the firmware only moves over visible rows, so "Older"/"Newer" rows flip pages.
    const rows: [string, () => void][] = []
    const per = LIST_ROWS - 2 // room for the New/Newer row and the Older row
    const pages = Math.max(1, Math.ceil(this.sessions.length / per))
    this.page = Math.min(this.page, pages - 1)
    rows.push(this.page === 0 ? [NEW_ROW, () => this.openNew()] : ['▲ Newer sessions', () => { this.page--; this.sync() }])
    const start = this.page * per
    this.sessions.slice(start, start + per).forEach((x, i) =>
      rows.push([`${ICON[x.status]} ${LABEL[x.status]} · ${x.name}`.slice(0, ROW_CHARS), () => this.open(start + i)]))
    if (this.page < pages - 1) rows.push(['▼ Older sessions', () => { this.page++; this.sync() }])
    this.rowActions = rows.map(r => r[1])
    const more = pages > 1 ? `  (page ${this.page + 1}/${pages})` : ''
    this.set({
      text: `Claude sessions${more}\n${waiting}${note || 'Swipe, then L tap to open'}`,
      items: rows.map(r => r[0]),
    })
  }

  // index: list row the firmware had highlighted (undefined if only a side event arrived).
  input(g: Gesture, side: Side, index?: number) {
    if (g === 'hold' || g === 'release') return
    if (g === 'up' || g === 'down') { // left-temple swipe scrolls the log on an open session (lists move in firmware elsewhere)
      if (side !== 'R' && this.view === 'detail' && this.selected && !this.holding && !this.pending) { this.back = Math.max(0, this.back + (g === 'up' ? 1 : -1)); this.sync() }
      return
    }
    const row = index ?? (side === 'L' ? 1 : 0)
    if (this.holding) { // recording: tap = send, double-tap or the Discard row = discard
      if (g === 'double' || (side === undefined && row === 1)) void this.discardRecording()
      else void this.holdEnd()
      return
    }
    const a = this.view === 'detail' && this.selected ? this.pending : undefined
    if (a) { // choices first: any tap confirms the highlighted row
      if (g === 'tap') void this.decide(a.id, row === 0)
      return
    }
    if (this.view === 'detail') { // also while a just-opened session is still arriving
      if (g === 'double') return side === 'L' ? this.openList() : void (this.selected && this.cancelTask()) // right double-tap = cancel the task
      return side === 'L' ? this.openList() : void (this.selected && this.holdStart())
    }
    // session list: tap opens the highlighted row, left double-tap exits
    if (g === 'double') return side === 'R' ? undefined : this.exitApp() // root page: system exit confirmation
    this.rowActions[row]?.()
  }

  private async decide(id: string, allow: boolean) {
    if (!this.relay.canControl) return this.status('Approve: remote control is off (see phone)', 4000)
    this.status(await this.relay.decide(id, allow) ? (allow ? '✓ Allowed' : '✕ Denied') : 'Approve failed (see phone)', 3000)
  }

  // Left tap on "+ New session": open an empty Claude window on the PC and stay on it.
  async openNew() {
    this.status('… Opening a new session on the PC')
    const id = await this.relay.newSession('')
    if (!id) return this.status('New session failed', 4000)
    this.selectedId = id; this.back = 0; this.view = 'detail'
    this.status('', 0)
  }

  openList() { this.view = 'list'; this.page = 0; this.sync() }

  open(index: number) {
    const s = this.sessions[index]
    if (!s) return
    this.selectedId = s.id
    this.back = 0
    this.view = 'detail'
    this.sync()
  }

  private async cancelTask() {
    const s = this.selected
    if (!s) return
    if (!this.relay.canControl) return this.status('Cancel: remote control is off (see phone)', 4000)
    this.status('■ Cancelling...')
    // The PC can only close windows it opened (phone/glasses instructions, new sessions, startup window).
    this.status(await this.relay.cancel(s.id) ? '■ Cancelled: window closed' : 'Cancel: only windows opened from phone/glasses', 4000)
  }

  private async discardRecording() {
    this.holding = false
    await this.recorder.stop()
    this.status('Recording discarded', 2000)
  }

  // Record from the glasses mics until the next tap, then speech-to-text on the PC and
  // send the text to the open session (or start a new session).
  async holdStart() {
    if (this.holding || this.view === 'list') return
    if (!this.relay.canControl) return this.status('Voice: remote control is off (see phone)', 4000)
    if (!this.relay.state.caps.stt) return this.status('Voice: speech-to-text not installed on PC', 4000)
    if (this.recorder.busy) return this.status('Voice: phone is recording', 3000)
    this.holding = true
    const ok = await this.recorder.start('glasses').catch(() => false)
    if (!ok) { this.holding = false; return this.status('Voice: microphone failed', 3000) }
    this.status('')
    this.overlay = { text: `●  REC  ●  Speak now\n━━━━━━━━━━━━━━━━\nTo: ${this.selected?.name ?? 'session'}`, items: ['■ Tap: stop and send', '✕ Double-tap: discard'] }
    this.sync()
  }

  async holdEnd() {
    if (!this.holding) return
    this.holding = false
    const sessionId = this.selectedId
    this.overlay = { text: '■ Recording stopped\n━━━━━━━━━━━━━━━━\nTranscribing...', items: ['… please wait'] }
    this.sync()
    const pcm = await this.recorder.stop()
    if (pcm.length < 16000) return this.status('Voice: too short, speak longer', 3000) // < 0.5 s
    const text = await this.relay.transcribe(pcm)
    if (!text) return this.status(text === '' ? 'Voice: no speech heard' : 'Voice: transcription failed', 4000)
    this.status('… Sending')
    const sent = !!sessionId && await this.relay.sendPrompt(sessionId, text)
    this.status(sent ? `▶ Sent: ${text.length > 60 ? text.slice(0, 59) + '…' : text}` : 'Voice: send failed', 6000)
  }

  private status(text: string, clearAfterMs = 0) {
    this.overlay = null
    clearTimeout(this.voiceTimer)
    this.voice = text
    if (clearAfterMs) this.voiceTimer = setTimeout(() => { this.voice = ''; this.sync() }, clearAfterMs)
    this.sync()
  }
}
