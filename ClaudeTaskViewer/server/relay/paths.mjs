// Where things live. Two layouts:
//  - folder install (zip / git): everything next to the code, as before (server/.env, server/qr.html ...)
//  - packaged ctv / ctv.exe (single executable): code inside the binary, resources next to it,
//    your settings in a per-user folder that survives upgrades.
import { isSea } from 'node:sea'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PACKAGED = isSea()
const userDir = () => process.platform === 'win32'
  ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'VoiceDeck')
  : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'voicedeck')

// Settings, logs, QR page. CTV_HOME overrides (tests, portable use).
export const DATA_DIR = process.env.CTV_HOME || (PACKAGED ? userDir() : fileURLToPath(new URL('..', import.meta.url)))
// Read-only resources shipped with the app (worker/, whisper/).
export const APP_DIR = PACKAGED ? dirname(process.execPath) : fileURLToPath(new URL('..', import.meta.url))
export const dataFile = name => join(DATA_DIR, name)
