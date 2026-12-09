// This app's device key (P-256). The public half is registered on the PC with a one-time QR; every
// connection to the Worker is signed with the private half ("voicedeck:<id>:<ts>"), so a leaked QR is
// useless once used and a removed device is cut off at once.
// Kept as JWK in the Even app's private storage (IndexedDB isn't reliable across Android WebView restarts).
export interface Device { id: string; key: JsonWebKey } // key = private JWK

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function newKey(): Promise<{ key: JsonWebKey; pub: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify'])
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { key: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } }
}

// Query string for a signed /ws connect (valid ~2 minutes on the Worker).
export async function signedQuery(d: Device): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', d.key, ALG, false, ['sign'])
  const ts = Date.now()
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`voicedeck:${d.id}:${ts}`))
  return `device=${encodeURIComponent(d.id)}&ts=${ts}&sig=${b64url(sig)}`
}
