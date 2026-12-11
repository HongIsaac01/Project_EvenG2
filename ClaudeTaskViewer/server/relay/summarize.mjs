// Turns one Claude Code hook payload into a status + one short display line.
// Tool lines stay short; prompts and replies are kept near whole (the glasses text scrolls, hook caps replies at 1000).

const MAX = 80

function clip(s, max = MAX) {
  const flat = String(s ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat
}

function toolDetail(input = {}) {
  return clip(input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.description ?? '')
}

export function summarize(p) {
  switch (p.hook_event_name) {
    case 'SessionStart': return { status: 'idle', line: 'Session started' }
    case 'UserPromptSubmit': return { status: 'working', line: `> ${clip(p.prompt, 300)}` }
    case 'PreToolUse': {
      const d = toolDetail(p.tool_input)
      return { status: 'working', line: d ? `* ${p.tool_name}: ${d}` : `* ${p.tool_name}` }
    }
    // Only a permission prompt needs the user; "waiting for your input" just means Claude is idle.
    case 'Notification': return { status: /permission|approv/i.test(p.message ?? '') ? 'waiting' : 'idle', line: `! ${clip(p.message)}` }
    case 'Stop': return { status: 'done', line: p.last_assistant_message ? `◀ ${clip(p.last_assistant_message, 1000)}` : 'Done' }
    case 'SessionEnd': return { status: 'ended', line: 'Session ended' }
    default: return { status: null, line: clip(p.hook_event_name ?? 'event') }
  }
}
