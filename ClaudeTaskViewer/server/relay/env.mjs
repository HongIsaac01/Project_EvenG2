import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DATA_DIR, dataFile } from './paths.mjs'

export const ENV_PATH = dataFile('.env')

// Loads server/.env regardless of cwd; real env vars win.
export function loadEnv() {
  try { process.loadEnvFile(ENV_PATH) } catch (e) { if (e.code !== 'ENOENT') throw e }
}

// Sets KEY=value in server/.env (replacing an existing line), keeps everything else.
export function setEnv(key, value) {
  const lines = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8').split(/\r?\n/).filter(Boolean) : []
  const rest = lines.filter(l => !l.startsWith(`${key}=`))
  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(ENV_PATH, [...rest, `${key}=${value}`].join('\n') + '\n', { mode: 0o600 })
}
