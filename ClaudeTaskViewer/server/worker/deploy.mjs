// Deploys the cloud relay (Cloudflare Worker + Durable Object) to YOUR Cloudflare account
// and saves its URL + agent secret in server/.env. Safe to re-run (updates the Worker).
// Usage (from the server folder): node worker/deploy.mjs
import { execSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { loadEnv, setEnv } from '../relay/env.mjs'

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR, PACKAGED } from '../relay/paths.mjs'

const WORKER_DIR = PACKAGED ? join(APP_DIR, 'worker') : fileURLToPath(new URL('.', import.meta.url))
// Packaged app: a private Node lives in <app>/node (no PATH change, no restart). Folder install: system npx.
const npx = join(APP_DIR, 'node', process.platform === 'win32' ? 'npx.cmd' : 'bin/npx')
const WRANGLER = `${PACKAGED && existsSync(npx) ? `"${npx}"` : 'npx'} --yes wrangler@4`
// wrangler's child processes must find the same private Node: put it first on PATH for this run only.
const env = PACKAGED && existsSync(npx) ? { ...process.env, PATH: `${join(npx, '..')}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` } : process.env
const sh = (cmd, opts = {}) => execSync(`${WRANGLER} ${cmd}`, { cwd: WORKER_DIR, encoding: 'utf8', env, ...opts })

loadEnv()

// Worker name = first part of the URL: https://<name>.<account subdomain>.workers.dev
const validName = n => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(n)
// Always asked (the saved name is the default), so re-running install can rename it.
const saved = validName(process.env.CTV_WORKER_NAME || '') ? process.env.CTV_WORKER_NAME : 'voicedeck'
// Wrapped (no top-level await): the packaged app bundles this file as CommonJS.
async function main() {
  let name = ''
  while (!validName(name)) {
    if (!process.stdin.isTTY) { name = saved; break }
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    name = (await rl.question(`\n== 중계 서버 이름 정하기\n   내 중계 서버 주소의 앞부분이 돼요: https://<이름>.<계정>.workers.dev\n   그냥 Enter를 누르면 '${saved}'를 써요. 바꾸려면 영문 소문자/숫자/-로 입력 후 Enter.\n  이름 > `)).trim().toLowerCase() || saved
    rl.close()
    if (!validName(name)) console.log('  x 영문 소문자, 숫자, - 만 쓸 수 있어요 (예: my-claude)')
  }
  if (process.env.CTV_WORKER_NAME && name !== process.env.CTV_WORKER_NAME)
    console.log(`  note: the old Worker "${process.env.CTV_WORKER_NAME}" stays on Cloudflare; delete it in the dashboard if unused.`)

  console.log(`\n이름: ${name}\n== Cloudflare 로그인 상태 확인 중... (처음엔 도구를 내려받느라 1~2분 걸려요. Enter를 다시 누를 필요 없어요)`)
  let loggedIn = false
  try { loggedIn = !/not authenticated|You are not logged in/i.test(sh('whoami', { stdio: 'pipe' })) } catch {}
  if (!loggedIn) {
    console.log('\n== [1/3] Cloudflare 로그인: 브라우저가 열립니다. 계정이 없으면 거기서 가입(무료, 결제 수단 불필요) 후 Allow를 누르세요.')
    sh('login', { stdio: 'inherit' })
  }

  console.log('\n== [2/3] 중계 서버(Cloudflare Worker) 배포 중... 30초~1분 걸려요. 창을 닫지 마세요.')
  console.log('   처음이면 workers.dev 하위 도메인(영문 이름)을 정하라고 물을 수 있어요.')
  let out = ''
  try {
    out = sh(`deploy --name ${name}`, { stdio: ['inherit', 'pipe', 'inherit'] })
    process.stdout.write(out)
  } catch (e) {
    process.stdout.write(e.stdout ?? '')
    console.error('\n[오류] 배포 실패. 위 메시지를 확인하세요.\n  workers.dev 하위 도메인이 없다는 내용이면 https://dash.cloudflare.com → Workers & Pages에서 Hello World Worker를 하나 배포한 뒤 다시 실행하세요.')
    process.exit(1)
  }
  const url = out.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0]
  if (!url) { console.error('[오류] 배포 결과에서 workers.dev 주소를 찾지 못했어요. 위 메시지를 확인하세요.'); process.exit(1) }

  const secret = process.env.CTV_AGENT_SECRET || randomBytes(24).toString('base64url')
  console.log('\n== [3/3] PC 연결용 비밀키 등록 중...')
  sh(`secret put AGENT_SECRET --name ${name}`, { input: secret, stdio: ['pipe', 'inherit', 'inherit'] })

  setEnv('CTV_WORKER_NAME', name)
  setEnv('CTV_WORKER_URL', url)
  setEnv('CTV_AGENT_SECRET', secret)
  console.log(`\n완료! 중계 서버 주소: ${url}`)
  console.log('주소는 페어링 QR에 담겨 휴대폰으로 전달돼요. 따로 복사할 필요 없어요.')
  if (!PACKAGED) console.log('서버를 다시 시작하세요 (scripts/stop → scripts/start).')
}
main().catch(e => { console.error(`\n[오류] ${e.message}`); process.exit(1) })
