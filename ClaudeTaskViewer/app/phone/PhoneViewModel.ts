import type { Approval, Session } from '../core/session'
import type { Pairing } from '../core/pairing'
import type { Recorder } from '../core/recorder'
import type { Storage } from '../core/storage'
import { Observable } from '../core/observable'
import type { RelayState, RelayViewModel } from '../core/RelayViewModel'
import { t } from '../core/i18n'

export interface PhoneState extends RelayState {
  selected: Session | null
  canControl: boolean
  sttEnabled: boolean // user switch in the app
  recLimit: number // max recording seconds; 0 = until tap
  sttGuide: boolean // show the "install the model first" sheet
  recording: boolean
  draft: string
  sending: boolean
  glasses: 'connected' | 'off' | 'unknown' // G2 link state from the Even app
  pendingForSelected: Approval[]
}

// Phone screen: navigation, prompt composer, STT switch, approvals.
export class PhoneViewModel extends Observable<PhoneState> {
  private selectedId: string | null = null
  private relay: RelayViewModel
  private scanQr: () => Promise<Pairing | 'cancel' | 'invalid'>
  private recorder: Recorder
  private storage: Storage
  private local = { sttEnabled: false, sttGuide: false, recording: false, draft: '', sending: false, glasses: 'unknown' as PhoneState['glasses'], recLimit: 60 }

  constructor(relay: RelayViewModel, scanQr: () => Promise<Pairing | 'cancel' | 'invalid'>, recorder: Recorder, storage: Storage, sttEnabled: boolean, recLimit: number) {
    super(PhoneViewModel.derive(relay, null, { sttEnabled, sttGuide: false, recording: false, draft: '', sending: false, glasses: 'unknown', recLimit }))
    this.relay = relay
    this.scanQr = scanQr
    this.recorder = recorder
    this.storage = storage
    this.local.sttEnabled = sttEnabled
    this.local.recLimit = recLimit
    relay.subscribe(() => this.sync())
  }

  private static derive(relay: RelayViewModel, selectedId: string | null, local: PhoneViewModel['local']): PhoneState {
    const r = relay.state
    const selected = r.sessions.find(s => s.id === selectedId) ?? null
    return {
      ...r, ...local, selected,
      canControl: relay.canControl,
      pendingForSelected: selected ? r.approvals.filter(a => a.sessionId === selected.id) : r.approvals,
    }
  }

  private sync(patch: Partial<PhoneViewModel['local']> = {}) {
    Object.assign(this.local, patch)
    this.set(PhoneViewModel.derive(this.relay, this.selectedId, this.local))
  }

  select(id: string | null) {
    this.selectedId = id
    this.sync({ draft: '' })
  }

  disconnect() { this.sync({ sttEnabled: false }); this.relay.disconnect() }

  setGlasses(glasses: PhoneState['glasses']) { this.sync({ glasses }) }

  async scan() { this.relay.applyPairing(await this.scanQr().catch(() => 'invalid' as const)) }

  setDraft(draft: string) { this.local.draft = draft } // no re-render while typing

  async send() {
    const text = this.local.draft.trim()
    if (!text || this.local.sending) return
    this.sync({ sending: true })
    // No session open: start a new one in the PC work folder.
    const ok = this.selectedId ? await this.relay.sendPrompt(this.selectedId, text) : !!await this.relay.newSession(text)
    this.sync({ sending: false, draft: ok ? '' : this.local.draft })
  }

  openOnPc() { if (this.selectedId) this.relay.openOnPc(this.selectedId) }

  // Closes the PC window this app opened for the session (same as the glasses' right double-tap).
  async endSession() {
    if (!this.selectedId || !confirm(t('이 세션의 PC 창을 닫을까요? 진행 중인 작업도 멈춰요.', "Close this session's window on the PC? Any running task stops too."))) return
    if (!await this.relay.cancel(this.selectedId)) alert(t('휴대폰·안경에서 연 창만 닫을 수 있어요.', 'Only windows opened from the phone or glasses can be closed.'))
  }

  decide(id: string, allow: boolean) { this.relay.decide(id, allow) }

  // STT switch: turning it on first shows the setup guide unless the PC already has the model running.
  setRecLimit(sec: number) {
    this.recorder.setLimit(sec)
    this.storage.saveRecLimit(sec)
    this.sync({ recLimit: sec })
  }

  toggleStt() {
    if (this.local.sttEnabled) {
      this.storage.saveStt(false)
      return this.sync({ sttEnabled: false })
    }
    if (!this.relay.state.caps.stt) return this.sync({ sttGuide: true })
    if (!this.relay.state.caps.remote) return this.relay.notify(t('음성 입력은 "휴대폰·안경 지시 허용"을 켜야 쓸 수 있어요.', 'Voice input needs "Allow phone & glasses control" turned on.'))
    this.storage.saveStt(true)
    this.sync({ sttEnabled: true })
  }

  closeGuide() { this.sync({ sttGuide: false }) }

  toggleRemote() { this.relay.setRemote(!this.relay.state.caps.remote) }


  private parts: Promise<string | null>[] = [] // transcriptions of the current recording's 30 s parts

  async toggleRecording() {
    if (!this.local.recording) {
      if (this.recorder.busy) return this.relay.notify(t('안경에서 녹음 중이에요.', 'Recording on the glasses.'))
      this.parts = []
      const ok = await this.recorder.start('phone', pcm => this.parts.push(this.relay.transcribe(pcm))).catch(() => false)
      if (!ok) return this.relay.notify(t('휴대폰 마이크를 켜지 못했어요. 마이크 권한을 확인해주세요.', "Couldn't start the phone mic. Check the microphone permission."))
      return this.sync({ recording: true })
    }
    this.sync({ recording: false })
    const pcm = await this.recorder.stop()
    if (!this.parts.length && pcm.length < 16000) return this.relay.notify(t('너무 짧아요. 버튼을 누르고 말한 뒤 다시 눌러주세요.', 'Too short. Press, speak, then press again.'))
    if (pcm.length >= 16000) this.parts.push(this.relay.transcribe(pcm))
    const text = await this.relay.joinParts(this.parts)
    if (text) this.sync({ draft: (this.local.draft ? this.local.draft + ' ' : '') + text })
  }
}
