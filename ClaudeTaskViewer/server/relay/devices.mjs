// Registered devices (Even app + status-page browsers). This PC owns the list; the Worker only gets
// each device's public key and lets a phone/browser in when it signs with the matching private key.
// A device joins with a one-time pairing secret (QR / link from this PC or from another registered device).
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dataFile } from './paths.mjs'

const FILE = dataFile('devices.json')
let devices = []
try { if (existsSync(FILE)) devices = JSON.parse(readFileSync(FILE, 'utf8')) } catch { devices = [] }
const save = () => writeFileSync(FILE, JSON.stringify(devices, null, 2), { mode: 0o600 })

const secrets = new Map() // one-time pairing secret -> expiresAt

export function newPairing(ttlMs) {
  for (const [s, exp] of secrets) if (exp < Date.now()) secrets.delete(s)
  const secret = randomBytes(18).toString('base64url')
  secrets.set(secret, Date.now() + ttlMs)
  return { secret, expiresAt: Date.now() + ttlMs }
}

// P-256 public key as JWK, nothing else accepted (the Worker imports it as-is).
const validPub = k => k && k.kty === 'EC' && k.crv === 'P-256' && typeof k.x === 'string' && typeof k.y === 'string'
  && /^[\w-]{40,48}$/.test(k.x) && /^[\w-]{40,48}$/.test(k.y)

export function pair({ secret, pub, name, kind }) {
  const exp = typeof secret === 'string' && secrets.get(secret)
  if (!exp || exp < Date.now()) return { error: '등록 코드가 만료됐거나 이미 사용됐어요. PC에서 새 QR/링크를 받으세요.' }
  if (!validPub(pub)) return { error: 'invalid key' }
  secrets.delete(secret) // one-time
  const d = {
    id: randomUUID(), kind: kind === 'app' ? 'app' : 'web',
    name: String(name ?? '').replace(/[\r\n]/g, ' ').slice(0, 40) || 'device',
    pub: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y }, createdAt: Date.now(), lastSeen: Date.now(),
  }
  devices.push(d)
  save()
  return { id: d.id }
}

export function removeDevice(id) {
  const n = devices.length
  devices = devices.filter(d => d.id !== id)
  if (devices.length === n) return false
  save()
  return true
}

export function touch(id) { const d = devices.find(x => x.id === id); if (d) d.lastSeen = Date.now() }

export const listDevices = self => devices.map(({ id, kind, name, createdAt, lastSeen }) => ({ id, kind, name, createdAt, lastSeen, self: id === self }))
export const publicKeys = () => devices.map(({ id, pub }) => ({ id, pub }))
