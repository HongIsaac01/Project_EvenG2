import test from 'node:test'
import assert from 'node:assert/strict'
import { merge, toWin, toWsl } from './hooks-install.mjs'

const tpl = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node "/ABSOLUTE/PATH/TO/ClaudeTaskViewer/server/relay/hook.mjs"' }] }] } }
const other = { matcher: '*', hooks: [{ type: 'command', command: 'echo hi' }] }

test('adds hooks with real path, keeps other settings and hooks', () => {
  const r = merge({ model: 'x', hooks: { Stop: [other] } }, tpl, 'C:/me/server/relay/hook.mjs')
  assert.equal(r.model, 'x')
  assert.deepEqual(r.hooks.Stop[0], other)
  assert.equal(r.hooks.Stop[1].hooks[0].command, 'node "C:/me/server/relay/hook.mjs"')
})

test('re-run does not duplicate; path updates', () => {
  const once = merge({}, tpl, '/a/relay/hook.mjs')
  const twice = merge(once, tpl, '/b/relay/hook.mjs')
  assert.equal(twice.hooks.Stop.length, 1)
  assert.equal(twice.hooks.Stop[0].hooks[0].command, 'node "/b/relay/hook.mjs"')
})

test('remove leaves only other hooks', () => {
  const r = merge(merge({ hooks: { Stop: [other] } }, tpl, '/a/relay/hook.mjs'), tpl, '', true)
  assert.deepEqual(r.hooks.Stop, [other])
})

test('WSL <-> Windows path conversion', () => {
  assert.equal(toWin('/mnt/c/Users/me/ctv/server/relay/hook.mjs'), 'C:/Users/me/ctv/server/relay/hook.mjs')
  assert.equal(toWsl('C:/Users/me/ctv/server/relay/hook.mjs'), '/mnt/c/Users/me/ctv/server/relay/hook.mjs')
})
