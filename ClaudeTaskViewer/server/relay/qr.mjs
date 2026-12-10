// Shows a one-time QR that registers the Even app as a device, and a one-time link that registers
// a browser for the Worker status page. Registered devices are managed on the status page.
import QRCode from 'qrcode-terminal/vendor/QRCode/index.js'
import QRErrorCorrectLevel from 'qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dataFile } from './paths.mjs'
import { loadEnv } from './env.mjs'

loadEnv()


// One-time pairing secret from the running relay (10 min for the app QR, 30 min for the browser link).
// The QR/link stops working once a device used it; after that only registered devices get in.
const url = process.env.CTV_WORKER_URL || ''
export async function newSecret(long) {
  let r = null
  for (let i = 0; i < 60 && !r?.ok; i++) { // `ctv start` calls this right after launching the relay; first launch of a new exe is slow (antivirus scan)
    if (i) await new Promise(ok => setTimeout(ok, 500))
    r = await fetch(`http://127.0.0.1:${process.env.PORT || 8788}/pairing/new`, {
      method: 'POST', headers: { Authorization: `Bearer ${process.env.CTV_CONTROL_TOKEN}` }, body: JSON.stringify({ long }),
    }).catch(() => null)
  }
  if (!r?.ok) {
    console.error('[오류] 중계 서버가 응답하지 않아요. 아래 로그의 마지막 줄을 확인하세요. 다시 시도: ctv stop → ctv start')
    try { console.error(readFileSync(dataFile('relay.log'), 'utf8').trim().split('\n').slice(-15).join('\n')) } catch {}
    process.exit(1)
  }
  return (await r.json()).secret
}
// The QR is shown in the browser only: terminal QRs often fail to scan (font line gaps, dark themes).
// qr.html holds the token(s): it is git-ignored and left out of release zips.
export function qrSvg(text) {
  const q = new QRCode(-1, QRErrorCorrectLevel.M)
  q.addData(text)
  q.make()
  const n = q.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4},${r + 4}h1v1h-1z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`
}
// Wrapped (no top-level await): the packaged app bundles this file as CommonJS.
async function main() {
  if (!url) { console.error('Cloud relay not set up. Run: ctv deploy'); process.exit(1) }
  // Format must match parsePairing() in app/core/pairing.ts.
  const payload = `ctv://pair?secret=${encodeURIComponent(await newSecret(false))}&url=${encodeURIComponent(url)}`
  const web = `${url}/#pair=${encodeURIComponent(await newSecret(true))}`
  console.log('This QR registers one device (10 minutes, one use). Do not share it.')

  const file = dataFile('qr.html')
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>VoiceDeck QR</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff;font-family:sans-serif"><div style="text-align:center"><div style="width:min(80vmin,520px)">${qrSvg(payload)}</div><p>VoiceDeck → QR로 연결 → 이 화면을 찍으세요. (10분 안에 한 번만 쓸 수 있어요)</p><p><a href="${web}" rel="noreferrer">이 브라우저를 등록하고 상태판 열기</a> (30분 안에 한 번)</p></div>`, { mode: 0o600 })
  console.log(`Pairing QR opened in your browser. Scan it in VoiceDeck → "QR로 연결".\nIf no browser opened, open this file: ${file}`)
  if (!process.argv.includes('--no-open')) {
    const open = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', file]] : process.env.WSL_DISTRO_NAME ? null : ['xdg-open', [file]]
    if (open) spawn(open[0], open[1], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
  }
}
// The management window imports this file for qrSvg/newSecret only.
if (!globalThis.ctvQrLib) main()
