import { type EvenAppBridge, AudioInputSource } from '@evenrealities/even_hub_sdk'

// Records until the user taps or the length limit (setting; 0 = no limit) is reached: every 30 s of audio is handed to onChunk (transcribed while
// recording), so no single upload grows past the relay / Cloudflare limits.
const CHUNK_BYTES = 16000 * 2 * 30 // 30 s of 16 kHz s16le mono

// Collects PCM (16 kHz, s16le, mono) between start() and stop(), from the phone or the glasses mics.
// One instance is shared by phone and glasses, since only one capture can run at a time.
export function createRecorder(bridge: EvenAppBridge) {
  let chunks: Uint8Array[] = []
  let size = 0
  let recording = false
  let total = 0 // bytes this recording
  let limitSec = 60 // max recording length in seconds; 0 = until the user taps
  let onChunk: ((pcm: Uint8Array) => void) | undefined
  const drain = () => {
    const out = new Uint8Array(size)
    let o = 0
    for (const c of chunks) { out.set(c, o); o += c.length }
    chunks = []
    size = 0
    return out
  }

  bridge.onEvenHubEvent(e => {
    const pcm = e.audioEvent?.audioPcm
    if (!recording || !pcm || (limitSec && total >= limitSec * 32000)) return // past the limit: keep listening, drop audio
    total += pcm.length
    chunks.push(pcm)
    size += pcm.length
    if (size >= CHUNK_BYTES) onChunk?.(drain())
  })

  return {
    get busy() { return recording },
    setLimit(sec: number) { limitSec = sec },
    async start(mic: 'phone' | 'glasses' = 'phone', chunk?: (pcm: Uint8Array) => void) {
      chunks = []
      size = 0
      total = 0
      onChunk = chunk
      recording = true
      return bridge.audioControl(true, mic === 'glasses' ? AudioInputSource.Glasses : AudioInputSource.Phone)
    },
    // Returns the audio not yet handed to onChunk.
    async stop(): Promise<Uint8Array> {
      recording = false
      onChunk = undefined
      await bridge.audioControl(false)
      return drain()
    },
  }
}

export type Recorder = ReturnType<typeof createRecorder>
