// Single entry for the packaged app (ctv / ctv.exe), also runnable as `node relay/ctv.mjs <command>`.
// Commands: app | start [--no-qr] | stop | relay | hook | qr | token [--rotate] | hooks [--remove] | deploy | stt-setup
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_DIR, DATA_DIR, PACKAGED, dataFile } from './paths.mjs'

const win = process.platform === 'win32'
const self = sub => PACKAGED ? [process.execPath, [sub]] : [process.execPath, [fileURLToPath(import.meta.url), sub]]
const alive = f => { try { process.kill(Number(readFileSync(f, 'utf8')), 0); return true } catch { return false } }
// Whisper lives next to the app (read-only); its venv goes in the user folder when packaged.
const sttEnv = () => ({ ...process.env, CTV_HOME: DATA_DIR, ...(PACKAGED && { CTV_VENV: join(DATA_DIR, 'whisper-venv') }) })

function background(name, cmd, args, env = process.env) {
  const pid = dataFile(`.${name}.pid`)
  if (alive(pid)) return console.log(`${name} already running.`)
  const log = openSync(dataFile(`${name}.log`), 'a')
  const child = spawn(cmd, args, { detached: true, stdio: ['ignore', log, log], env, windowsHide: true })
  writeFileSync(pid, String(child.pid))
  child.unref()
  console.log(`${name} started, log: ${dataFile(`${name}.log`)}`)
}

// Stops a background process started by background(); waits so its files are released.
function stopProc(name) {
  const pid = dataFile(`.${name}.pid`)
  if (!alive(pid)) return rmSync(pid, { force: true })
  const n = readFileSync(pid, 'utf8').trim()
  // Windows: whisper runs under cmd.exe, so kill the whole tree.
  if (win) spawnSync('taskkill', ['/pid', n, '/T', '/F'], { stdio: 'ignore' })
  else process.kill(Number(n))
  rmSync(pid, { force: true })
  console.log(`${name} stopped.`)
}

const commands = {
  relay: () => import('./server.mjs'),
  hook: () => import('./hook.mjs'),
  qr: () => import('./qr.mjs'),
  token: () => import('./token.mjs'),
  hooks: async () => (await import('./hooks-install.mjs')).main(),
  deploy: () => import('../worker/deploy.mjs'),
  // Installs Claude Code (official native installer) if missing, and logs in on first use.
  async 'claude-setup'() {
    const { spawnSync } = await import('node:child_process')
    const { homedir } = await import('node:os')
    const { setEnv } = await import('./env.mjs')
    const local = join(homedir(), '.local', 'bin', win ? 'claude.exe' : 'claude') // where the native installer puts it
    const onPath = () => spawnSync(win ? 'where' : 'which', ['claude'], { stdio: 'ignore' }).status === 0
    console.log('\n== Claude Code 확인 중...')
    if (!onPath() && !existsSync(local)) {
      console.log('Claude Code가 없어요. 설치 중... (1~3분, 창을 닫지 마세요)')
      const r = win
        ? spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'], { stdio: 'inherit' })
        : spawnSync('bash', ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], { stdio: 'inherit' })
      if (r.status !== 0 || (!onPath() && !existsSync(local))) throw new Error('Claude Code 설치 실패. 위 메시지를 확인하거나 https://docs.claude.com/en/docs/claude-code/setup 를 따라 직접 설치하세요.')
    }
    // The Windows native installer leaves %USERPROFILE%\.local\bin off PATH ("claude" not found in a new terminal):
    // add it to the user PATH for good, and to this process so the steps below find it.
    if (win && existsSync(local) && !onPath()) {
      const dir = dirname(local)
      spawnSync('powershell.exe', ['-NoProfile', '-Command', `$p=[Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains '${dir}') { [Environment]::SetEnvironmentVariable('Path', (($p.TrimEnd(';') + ';${dir}').TrimStart(';')), 'User') }`], { stdio: 'inherit' })
      process.env.PATH = `${process.env.PATH};${dir}`
      console.log(`PATH에 추가했어요: ${dir} (새로 여는 터미널부터 claude 명령이 돼요)`)
    }
    if (!onPath() && existsSync(local)) setEnv('CTV_CLAUDE_BIN', local)
    const bin = onPath() ? 'claude' : local
    // shortcut: login is detected from Claude Code's own files; if their location changes we just show the login once more.
    const loggedIn = () => existsSync(join(homedir(), '.claude', '.credentials.json'))
      || (() => { try { return /"oauthAccount"/.test(readFileSync(join(homedir(), '.claude.json'), 'utf8')) } catch { return false } })()
    if (loggedIn()) return console.log('Claude Code 준비 완료 (로그인됨).')
    console.log(`
== Claude 로그인 (처음 한 번)
   곧 이 창에서 Claude가 열려요. 아래 순서대로 하세요:
   1. 테마/안내 화면이 나오면 Enter로 넘기세요.
   2. 로그인 방식에서 "Claude account with subscription"(Pro/Max 등)을 고르세요. 브라우저가 열리면 로그인 후 승인하세요.
   3. (선택) claude.ai/code와 Claude 앱에서도 대화를 보려면, 아래를 그대로 입력하고 Enter:
        /config
      목록에서 "Enable Remote Control for all sessions"를 찾아 켜고 Esc를 누르세요.
   4. 다 끝나면 아래를 입력하고 Enter. 다음 단계(Cloudflare)로 넘어가요:
        /exit
`)
    spawnSync(bin, [], { stdio: 'inherit', shell: win })
    console.log(loggedIn() ? 'Claude 로그인 완료.' : '[안내] 로그인이 확인되지 않았어요. 나중에 cmd에서 claude 를 실행해 로그인해도 돼요.')
  },
  app: async () => (await import('./manager.mjs')).main(),
  'stt-setup': () => {
    // Reinstall over a running Whisper: its python holds files in the venv (Permission denied), so stop it first.
    stopProc('whisper')
    const script = join(APP_DIR, 'whisper', win ? 'setup.bat' : 'setup.sh')
    spawn(win ? 'cmd.exe' : 'bash', win ? ['/c', script] : [script], { stdio: 'inherit', env: sttEnv() }).on('exit', c => process.exit(c ?? 1))
  },
  async start() {
    mkdirSync(DATA_DIR, { recursive: true })
    // First run: create tokens. Check the key, not the file: `ctv deploy` writes .env first.
    if (!existsSync(dataFile('.env')) || !/^CTV_TOKEN=/m.test(readFileSync(dataFile('.env'), 'utf8'))) await import('./token.mjs')
    process.argv.push('--if-missing')
    await (await import('./hooks-install.mjs')).main()
    console.log('\n== VoiceDeck 서버 시작 중...')
    background('relay', ...self('relay'))
    if (/^CTV_STT=1$/m.test(readFileSync(dataFile('.env'), 'utf8'))) {
      const run = join(APP_DIR, 'whisper', win ? 'run.bat' : 'run.sh')
      background('whisper', win ? 'cmd.exe' : 'bash', win ? ['/c', run] : [run], sttEnv())
    }
    if (!process.argv.includes('--no-qr')) {
      console.log('== 페어링 QR 준비 중... (처음엔 최대 30초)')
      await import('./qr.mjs')
      console.log('\n완료! 브라우저에 열린 QR 화면을 보세요. 휴대폰 VoiceDeck에서 "QR로 연결"을 누르고 그 QR을 찍으면 돼요.')
      console.log('서버는 백그라운드에서 계속 돌아요. 이 창은 닫아도 돼요 (설치 직후엔 20초 뒤 자동으로 닫혀요).')
    }
  },
  stop() { for (const name of ['relay', 'whisper']) stopProc(name) },
}

const cmd = process.argv[2]
if (!commands[cmd]) {
  console.log(`Usage: ctv <${Object.keys(commands).join('|')}>`)
  process.exit(cmd ? 1 : 0)
}
// Windows console "Quick Edit": a click in the window selects text and PAUSES the program until Enter,
// which looked like the setup hanging. Turn it off for this console (child processes share it).
if (win && ['claude-setup', 'deploy', 'stt-setup', 'start'].includes(cmd)) {
  const ps = `$s='[DllImport("kernel32.dll")]public static extern IntPtr GetStdHandle(int h);[DllImport("kernel32.dll")]public static extern bool GetConsoleMode(IntPtr h,out uint m);[DllImport("kernel32.dll")]public static extern bool SetConsoleMode(IntPtr h,uint m);';$k=Add-Type -MemberDefinition $s -Name C -Namespace Q -PassThru;$h=$k::GetStdHandle(-10);$m=0;[void]$k::GetConsoleMode($h,[ref]$m);[void]$k::SetConsoleMode($h,(($m -band -bnot 0x40) -bor 0x80))`
  spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'inherit' })
}
Promise.resolve().then(commands[cmd]).catch(e => { console.error(`\n[오류] ${e?.message ?? e}`); process.exit(1) })
