// Adds the VoiceDeck hooks to Claude Code's user settings (~/.claude/settings.json),
// filling in this folder's absolute path. Keeps every other setting and hook. Safe to re-run.
// Usage: node relay/hooks-install.mjs          (remove: node relay/hooks-install.mjs --remove)
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACKAGED } from './paths.mjs'
import template from './claude-settings.example.json' with { type: 'json' }

// Packaged: the hook is the ctv executable itself (`"<ctv>" hook`); folder install: node + relay/hook.mjs.
const HOOK = (PACKAGED ? process.execPath : fileURLToPath(new URL('hook.mjs', import.meta.url))).replaceAll('\\', '/')
// Claude Code runs hooks in Git Bash, or in PowerShell when Git Bash is missing. A quoted path followed by an
// argument ("C:/x/ctv.exe" hook) is a parse error in PowerShell, so the exe path goes unquoted: Windows uses
// the 8.3 short path (no spaces) when the real one has spaces.
const shortPath = p => {
  if (process.platform !== 'win32' || !p.includes(' ')) return p
  try { return execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${p}") do @echo %~sI`], { encoding: 'utf8' }).trim().replaceAll('\\', '/') } catch { return p }
}
const command = hook => PACKAGED ? `${shortPath(hook)} hook` : `node "${hook}"`
const isOurs = h => h.command?.includes('relay/hook.mjs') || /ctv(\.exe)?"? hook$/.test(h.command ?? '')

// Merges our hooks into a settings object (pure, for the self-check below).
export function merge(settings, template, hookPath, remove = false) {
  const hooks = { ...settings.hooks }
  for (const [event, groups] of Object.entries(template.hooks)) {
    const kept = (hooks[event] ?? [])
      .map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !isOurs(h)) }))
      .filter(g => g.hooks.length)
    const ours = remove ? [] : groups.map(g => ({ ...g, hooks: g.hooks.map(h => ({ ...h, command: command(hookPath) })) }))
    if (kept.length || ours.length) hooks[event] = [...kept, ...ours]
    else delete hooks[event]
  }
  const { hooks: _, ...rest } = settings
  return Object.keys(hooks).length ? { ...rest, hooks } : rest
}

// Path conversions for a Claude Code running on the other side of WSL.
export const toWin = p => p.replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`)
export const toWsl = p => p.replace(/^([A-Za-z]):\//, (_, d) => `/mnt/${d.toLowerCase()}/`)

const dirs = base => { try { return readdirSync(base).map(n => join(base, n, '.claude')).filter(existsSync) } catch { return [] } }

// Every Claude Code config folder on this PC: own home first, then the other side of WSL.
function candidates() {
  const list = [{ dir: join(homedir(), '.claude'), hook: HOOK, label: process.platform === 'win32' ? 'Windows' : 'Linux/WSL' }]
  if (process.env.WSL_DISTRO_NAME && HOOK.startsWith('/mnt/'))
    for (const dir of dirs('/mnt/c/Users')) list.push({ dir, hook: toWin(HOOK), label: 'Windows' })
  if (process.platform === 'win32') {
    let distros = []
    try { distros = execFileSync('wsl.exe', ['-l', '-q'], { encoding: 'utf16le', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).map(d => d.replace(/\0/g, '').trim()).filter(Boolean) } catch {}
    for (const d of distros) for (const dir of dirs(`\\\\wsl$\\${d}\\home`)) list.push({ dir, hook: toWsl(HOOK), label: `WSL ${d}` })
  }
  // Own home always offered; others only if Claude Code was used there.
  return list.filter((c, i) => i === 0 || existsSync(c.dir))
}

async function pick(list) {
  if (list.length === 1 || !process.stdin.isTTY) return list[0]
  console.log('Claude Code settings found in several places:')
  list.forEach((c, i) => console.log(`  ${i + 1}) [${c.label}] ${c.dir}`))
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const n = Number((await rl.question('Pick a number [Enter = 1] > ')).trim() || 1)
  rl.close()
  return list[n - 1] ?? list[0]
}

export async function main() {
  const remove = process.argv.includes('--remove')
  const list = candidates()
  // --if-missing (start scripts): skip when any Claude Code config already points at this folder's hook.
  const has = c => { try { return readFileSync(join(c.dir, 'settings.json'), 'utf8').includes(c.hook) } catch { return false } }
  if (process.argv.includes('--if-missing') && list.some(has)) return
  const { dir, hook } = await pick(list)
  const file = join(dir, 'settings.json')
  let settings = {}
  if (existsSync(file)) {
    try { settings = JSON.parse(readFileSync(file, 'utf8')) }
    catch { console.error(`${file} is not valid JSON. Fix it, then re-run.`); process.exit(1) }
    copyFileSync(file, file + '.bak') // one-step undo
  } else mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify(merge(settings, template, hook, remove), null, 2) + '\n')
  console.log(remove ? `Hooks removed from ${file}` : `Hooks added to ${file}\n  -> ${hook}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
