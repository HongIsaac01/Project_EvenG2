import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './summarize.mjs'

test('tool use shows tool and command', () => {
  assert.deepEqual(
    summarize({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm  test\n' } }),
    { status: 'working', line: '* Bash: npm test' },
  )
})

test('long prompt is clipped to 300 chars', () => {
  const { line } = summarize({ hook_event_name: 'UserPromptSubmit', prompt: 'x'.repeat(500) })
  assert.equal(line.length, 302) // "> " + 300
})

test('stop and notification map to statuses', () => {
  assert.equal(summarize({ hook_event_name: 'Stop' }).status, 'done')
  assert.equal(summarize({ hook_event_name: 'Notification', message: 'needs permission' }).line, '! needs permission')
})
