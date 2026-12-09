// Creates (or with --rotate, replaces) the two relay tokens in server/.env and prints them.
//   CTV_TOKEN          view token: watch sessions (safe to share with a viewer)
//   CTV_CONTROL_TOKEN  control token: send prompts, approve tools, speech-to-text
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dataFile } from './paths.mjs'
import { ENV_PATH } from './env.mjs'

const KEYS = ['CTV_TOKEN', 'CTV_CONTROL_TOKEN']
const rotate = process.argv.includes('--rotate')
const lines = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8').split(/\r?\n/).filter(Boolean) : []
const get = k => lines.find(l => l.startsWith(`${k}=`))?.slice(k.length + 1)

const values = Object.fromEntries(KEYS.map(k => [k, (!rotate && get(k)) || randomBytes(24).toString('base64url')]))
const changed = KEYS.some(k => values[k] !== get(k))

if (changed && rotate) rmSync(dataFile('devices.json'), { force: true }) // rotating = cut every registered device
if (changed) {
  const rest = lines.filter(l => !KEYS.some(k => l.startsWith(`${k}=`)))
  writeFileSync(ENV_PATH, [...KEYS.map(k => `${k}=${values[k]}`), ...rest].join('\n') + '\n', { mode: 0o600 })
}

console.log(changed ? `Tokens saved to ${ENV_PATH}:` : 'Tokens already exist (use --rotate to replace):')
console.log(`  view    CTV_TOKEN=${values.CTV_TOKEN}`)
console.log(`  control CTV_CONTROL_TOKEN=${values.CTV_CONTROL_TOKEN}`)
if (changed && lines.length) console.log('\nAll registered devices were removed. Restart the relay (ctv stop, ctv start) and register your devices again.')
