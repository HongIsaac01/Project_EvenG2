import { type EvenAppBridge, AudioInputSource } from '@evenrealities/even_hub_sdk'

const MAX_BYTES = 16000 * 2 * 60 // 60 s of 16 kHz 16-bit mono; matches the relay's audio cap

// Collects PCM (16 kHz, s16le, mono) between start() and stop(), from the phone or the glasses mics.
// One instance is shared by phone and glasses, since only one capture can run at a time.
export function createRecorder(bridge: EvenAppBridge) {
  let chunks: Uint8Array[] = []
  let size = 0
  let recording = false

  bridge.onEvenHubEvent(e => {
    const pcm = e.audioEvent?.audioPcm
    if (!recording || !pcm || size + pcm.length > MAX_BYTES) return
    chunks.push(pcm)
    size += pcm.length
  })

  return {
    get busy() { return recording },
    async start(mic: 'phone' | 'glasses' = 'phone') {
      chunks = []
      size = 0
      recording = true
      return bridge.audioControl(true, mic === 'glasses' ? AudioInputSource.Glasses : AudioInputSource.Phone)
    },
    async stop(): Promise<Uint8Array> {
      recording = false
      await bridge.audioControl(false)
      const out = new Uint8Array(size)
      let o = 0
      for (const c of chunks) { out.set(c, o); o += c.length }
      chunks = []
      return out
    },
  }
}

export type Recorder = ReturnType<typeof createRecorder>
