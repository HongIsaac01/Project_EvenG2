import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toMessage } from './history.mjs'

test('toMessage keeps prompts and replies, drops tool results and editor context', () => {
  const u = toMessage(JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { content: '<ide_selection>x</ide_selection>hi' } }))
  assert.equal(u.role, 'user'); assert.equal(u.text, 'hi')
  const a = toMessage(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', name: 'Bash' }] } }))
  assert.equal(a.text, 'ok\n[Bash]')
  assert.equal(toMessage(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result' }] } })), null)
  assert.equal(toMessage('not json'), null)
})
