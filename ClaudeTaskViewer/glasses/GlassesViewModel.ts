import type { Approval, Session, Status } from '../app/core/session'
import { Observable } from '../app/core/observable'
import type { RelayViewModel } from '../app/core/RelayViewModel'
import type { Recorder } from '../app/core/recorder'

const ICON: Record<Status, string> = { idle: '○', working: '▶', waiting: '!', done: '■', ended: '·' }
// Shown on each list row next to the icon, so no separate legend is needed.
const LABEL: Record<Status, string> = { idle: 'idle', working: 'working', waiting: 'needs you', done: 'done', ended: 'closed' }
const LIST_ROWS = 7 // rows visible in the full-screen list: the firmware only moves the highlight over visible rows
const ROW_CHARS = 60 // list item limit is 64
// textContainerUpgrade really allows 999 UTF-8 bytes (simulator: "exceeds limit of 999 bytes"); Korean is 3 bytes/char.
const PAGE_BYTES = 880 // leaves room for the header line
const enc = new TextEncoder()
const bytes = (t: string) => enc.encode(t).length

export type Side = 'L' | 'R' | undefined // undefined: firmware did not say which temple
export type Gesture = 'tap' | 'double' | 'up' | 'down' | 'hold' | 'release'

// Every screen has the same containers at the same place (the glasses don't move containers on rebuild):
// text on top (read-only), and a short native list of actions at the bottom (the only input target).
// scroll: the text takes input instead of the list, so the firmware scrolls it (swipes on a list never reach the app).
export interface GlassesState { text: string; items: string[]; scroll?: boolean }

export function approvalScreen(a: Approval, session: string | undefined, more: number): GlassesState {
  const body = a.summary.length > 200 ? a.summary.slice(0, 199) + '…' : a.summary
  return { text: `! Allow ${a.tool}?${more ? ` (+${more})` : ''}  ${session ?? ''}\n━━━━━━━━━━━━━━━━\n${body}`, items: ['✓ Allow', '✕ Deny'] }
}

// Chat order: oldest at the top, newest at the bottom; swipe up past the top for older pages.
// Single taps carry no temple on hardware (→ speak); double-taps do (L = list, R = cancel).
const DETAIL_ROW: string[] = [] // no action list: the log takes the whole screen (controls are in the phone help)

// Whole log in chunks, oldest first (each in chat order). Built from the oldest entry so an older chunk never
// changes when new lines arrive (a changed text resets the firmware scroll). The firmware scrolls inside a
// chunk and reports SCROLL_TOP / SCROLL_BOTTOM at its ends; the view model then flips chunks.
export function logPages(lines: string[]): string[] {
  const pages: string[] = []
  let cur = ''
  for (const line of lines) {
    for (const piece of split(line)) {
      const next = cur ? `${cur}\n${piece}` : piece
      if (cur && bytes(next) > PAGE_BYTES) { pages.push(cur); cur = piece } else cur = next
    }
  }
  if (cur || !pages.length) pages.push(cur || '(no messages yet)')
  return pages
}

// A single entry longer than a page is cut into page-sized pieces (in reading order).
function split(line: string): string[] {
  const out: string[] = []
  let cur = ''
  for (const c of line) { if (bytes(cur + c) > PAGE_BYTES) { out.push(cur); cur = '' } cur += c }
  return [...out, cur]
}

// page: absolute chunk index, or null = follow the newest. An older chunk gets a fixed header (no live status)
// so nothing on screen changes while it is read.
export function detailScreen(s: Session, note = '', page: number | null = null): GlassesState {
  const pages = logPages(s.lines)
  const last = pages.length - 1
  const p = page === null ? last : Math.min(page, last)
  const more = last ? `  ${p + 1}/${pages.length}` : ''
  let head = p < last ? `[ OPEN ] ${s.name}${more}` : `[ OPEN ] ${ICON[s.status]} ${s.name}${more}${note ? `  ${note}` : ''}`
  while (bytes(head) > 90) head = head.slice(0, -1) // page + head + tail must stay under 999 bytes
  const tail = p < last ? '\n▼ swipe down for newer' : ''
  return { text: `${head}\n${p ? '▲ swipe up for older\n' : ''}${pages[p]}${tail}`, items: DETAIL_ROW, scroll: true }
}

const NEW_ROW = '+ New session'
// Open sessions first (newest first), ended ones (window closed) last.
const byLive = (a: Session, b: Session) => Number(a.status === 'ended') - Number(b.status === 'ended') || b.updatedAt - a.updatedAt

// Glasses screen: maps temple gestures to actions; knows nothing about the SDK.
// Left temple = navigation, right temple = act. When the side is unknown, the highlighted row decides.
export class GlassesViewModel extends Observable<GlassesState> {
  private view: 'list' | 'detail' = 'list'
  private page = 0 // session list page (older sessions further down)
  private logPage: number | null = null // detail: absolute log chunk, null = newest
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
  private parts: Promise<string | null>[] = [] // transcriptions of the current recording's 30 s parts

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
      return this.set(detailScreen(s, [note, this.debug && `[${this.debug}]`].filter(Boolean).join(' '), this.logPage))
    }
    // The open session can be briefly missing from an update (e.g. a reconnect snapshot while the PC swaps its
    // window): stay on it instead of dropping to the list.
    if (this.view === 'detail' && this.selectedId) {
      return this.set({ text: `[ OPEN ] …\n━━━━━━━━━━━━━━━━\nUpdating session...${note ? `\n${note}` : ''}`, items: DETAIL_ROW })
    }
    this.view = 'list'
    const status = note || (this.approvals.length ? `! ${this.approvals.length} approval waiting` : '')
    // Paged: the firmware only moves over visible rows, so "Older"/"Newer" rows flip pages.
    const rows: [string, () => void][] = []
    if (status) rows.push([status.slice(0, ROW_CHARS), () => {}])
    const per = LIST_ROWS - 2 - rows.length // room for the New/Newer row and the Older row
    const pages = Math.max(1, Math.ceil(this.sessions.length / per))
    this.page = Math.min(this.page, pages - 1)
    rows.push(this.page === 0 ? [NEW_ROW, () => this.openNew()] : ['▲ Newer sessions', () => { this.page--; this.sync() }])
    const start = this.page * per
    this.sessions.slice(start, start + per).forEach((x, i) =>
      rows.push([`${ICON[x.status]} ${LABEL[x.status]} · ${x.name}`.slice(0, ROW_CHARS), () => this.open(start + i)]))
    if (this.page < pages - 1) rows.push(['▼ Older sessions', () => { this.page++; this.sync() }])
    this.rowActions = rows.map(r => r[1])
    this.set({ text: '', items: rows.map(r => r[0]) }) // '' = full-screen list, no header
  }

  // index: list row the firmware had highlighted (undefined if only a side event arrived).
  input(g: Gesture, side: Side, index?: number) {
    if (g === 'hold' || g === 'release') return
    if (g === 'up' || g === 'down') { // firmware scrolls inside the text; these arrive at its ends
      const s = this.view === 'detail' && !this.pending && !this.holding ? this.selected : undefined
      if (!s) return
      const last = logPages(s.lines).length - 1
      const cur = this.logPage ?? last
      const next = Math.max(0, Math.min(last, cur + (g === 'up' ? -1 : 1)))
      if (next === cur) return
      this.logPage = next === last ? null : next
      this.sync()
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
    // session list (root page): any double-tap, either temple or ring, opens the system exit dialog (store QA requirement)
    if (g === 'double') return this.exitApp()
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
    this.selectedId = id; this.logPage = null; this.view = 'detail'
    this.status('', 0)
  }

  openList() { this.view = 'list'; this.page = 0; this.sync() }

  open(index: number) {
    const s = this.sessions[index]
    if (!s) return
    this.selectedId = s.id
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
    this.parts = []
    const ok = await this.recorder.start('glasses', pcm => this.parts.push(this.relay.transcribe(pcm))).catch(() => false)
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
    if (!this.parts.length && pcm.length < 16000) return this.status('Voice: too short, speak longer', 3000) // < 0.5 s
    if (pcm.length >= 16000) this.parts.push(this.relay.transcribe(pcm))
    const text = await this.relay.joinParts(this.parts)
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
