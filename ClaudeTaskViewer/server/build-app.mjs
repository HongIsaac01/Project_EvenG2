// Builds the packaged app into release/app/: ctv(.exe) single executable + worker/ + whisper/.
// The installers (installer/ctv.iss, installer/build-deb.sh) wrap that folder.
// Usage: node server/build-app.mjs   (Node 22+, builds for the OS it runs on)
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SERVER = dirname(fileURLToPath(import.meta.url))
const OUT = join(SERVER, '..', 'release', 'app')
const BUILD = join(SERVER, '..', 'release', 'build')
const win = process.platform === 'win32'
const exe = join(OUT, win ? 'ctv.exe' : 'ctv')
// Run npx through node itself: npx.cmd needs shell:true on Windows, and cmd splits the esbuild --banner arg at its spaces.
const NPX_CLI = join(dirname(process.execPath), ...(win ? [] : ['..', 'lib']), 'node_modules', 'npm', 'bin', 'npx-cli.js')
const npx = (...args) => execFileSync(process.execPath, [NPX_CLI, '--yes', ...args], { cwd: SERVER, stdio: 'inherit' })

rmSync(OUT, { recursive: true, force: true })
rmSync(BUILD, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
mkdirSync(BUILD, { recursive: true })

// 1. One CommonJS file (SEA runs CJS). import.meta.url is only used outside packaged mode; give it a valid value.
npx('esbuild@0.25', 'relay/ctv.mjs', '--bundle', '--platform=node', '--target=node22', '--format=cjs',
  `--outfile=${join(BUILD, 'ctv.cjs')}`, '--define:import.meta.url=__ctvUrl',
  '--banner:js=const __ctvUrl = require("url").pathToFileURL(__filename).href;')

// 2. Node single executable: blob + copy of node + inject.
writeFileSync(join(BUILD, 'sea.json'), JSON.stringify({
  main: join(BUILD, 'ctv.cjs'), output: join(BUILD, 'ctv.blob'), disableExperimentalSEAWarning: true,
}))
execFileSync(process.execPath, ['--experimental-sea-config', join(BUILD, 'sea.json')], { stdio: 'inherit' })
copyFileSync(process.execPath, exe)
if (process.platform === 'darwin') execFileSync('codesign', ['--remove-signature', exe])
npx('postject@1.0.0-alpha.6', exe, 'NODE_SEA_BLOB', join(BUILD, 'ctv.blob'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', ...(process.platform === 'darwin' ? ['--macho-segment-name', 'NODE_SEA'] : []))

// 3. Resources the binary uses from beside itself.
cpSync(join(SERVER, 'worker', 'src'), join(OUT, 'worker', 'src'), { recursive: true })
copyFileSync(join(SERVER, 'worker', 'wrangler.toml'), join(OUT, 'worker', 'wrangler.toml'))
mkdirSync(join(OUT, 'whisper'))
for (const f of ['requirements.txt', 'stt_server.py', 'fetch_model.py', ...(win ? ['setup.bat', 'run.bat'] : ['setup.sh', 'run.sh'])])
  copyFileSync(join(SERVER, 'whisper', f), join(OUT, 'whisper', f))
// Management window (ctv app): page + the phone app's design kit.
cpSync(join(SERVER, 'manager'), join(OUT, 'manager'), { recursive: true })
cpSync(join(SERVER, '..', 'app', 'phone', 'kit'), join(OUT, 'manager', 'kit'), { recursive: true })
console.log(`\nBuilt ${OUT}`)
