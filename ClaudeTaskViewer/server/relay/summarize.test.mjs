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

test('glasses text: markdown stripped, structure kept, violations detected', async () => {
  const { glassesText, glassesViolation } = await import('./summarize.mjs')
  const md = '## Result\n**Done** with `npm test`.\n\n* one\n* two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```bash\nls\n```\nSee [docs](http://x) ✅'
  assert.ok(glassesViolation(md))
  const t = glassesText(md)
  assert.equal(t, 'Result\nDone with npm test.\n\n- one\n- two\n\na | b\n--+--\n1 | 2\n\nls\nSee docs')
  assert.ok(!glassesViolation(t))
  assert.ok(!glassesViolation('Plain answer.\n\n- item\n1. step'))
})

test('glasses text: table padded with | columns; small tables are not a violation', async () => {
  const { glassesText, glassesViolation } = await import('./summarize.mjs')
  const t = 'Sizes:\n\n| Name | Size |\n|:---|---:|\n| app | 2 MB |\n| server | 9 MB |\n\nDone.'
  assert.ok(!glassesViolation(t))
  assert.equal(glassesText(t), 'Sizes:\n\nName   | Size\n-------+-----\napp    | 2 MB\nserver | 9 MB\n\nDone.')
})
