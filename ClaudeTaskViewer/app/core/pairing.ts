import jsQR from 'jsqr'
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'

export interface Pairing { secret: string; url: string }

// Payload printed by server/relay/qr.mjs: ctv://pair?secret=<one-time>&url=https://<worker>
export const relayOrigin = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' || x.hostname === 'localhost' ? x.origin : '' } catch { return '' } }
export function parsePairing(text: string): Pairing | null {
  if (!text.startsWith('ctv://pair?')) return null
  const q = new URLSearchParams(text.slice('ctv://pair?'.length))
  const secret = q.get('secret') ?? ''
  const url = relayOrigin(q.get('url') ?? '')
  return /^[\w-]{16,64}$/.test(secret) && url ? { secret, url } : null
}

// Phone photos are huge; jsQR is size-sensitive, so try a few downscales (small first: fast, ignores screen moire).
const SIDES = [800, 1200, 1800]

async function decode(base64: string, mimeType: string): Promise<string | null> {
  const src = base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`
  const img = new Image()
  img.src = src
  await img.decode()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  for (const side of SIDES) {
    const scale = Math.min(1, side / Math.max(img.width, img.height))
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const hit = jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' })?.data
    if (hit) return hit
    if (scale === 1) break // already full size
  }
  return null
}

// Reads the pairing QR from a photo taken with the phone camera.
export async function scanPairing(bridge: EvenAppBridge): Promise<Pairing | 'cancel' | 'invalid'> {
  const photo = await bridge.captureImageFromCamera()
  if (!photo) return 'cancel'
  const text = await decode(photo.base64, photo.mimeType).catch(() => null)
  return (text && parsePairing(text)) || 'invalid'
}
