// Turns one Claude Code hook payload into a status + one short display line.
// Tool lines stay short; prompts and replies are kept near whole (the glasses text scrolls, hook caps replies at 3000).

const MAX = 80

function clip(s, max = MAX) {
  const flat = String(s ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat
}

function toolDetail(input = {}) {
  return clip(input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.description ?? '')
}

// Replies are read on the glasses: plain text in the firmware font. Remote runs get GLASSES_RULES as system
// context (hook.mjs), a reply breaking them is sent back once (glassesViolation), and glassesText strips what is left.
export const GLASSES_RULES = [
  'This reply is read on Even G2 smart glasses: a 576x288 plain-text display with one fixed font. Follow strictly:',
  '- Plain text only. No Markdown: no **bold**, *italics*, # headings, `backticks`, code blocks, links or horizontal rules.',
  '- Tables are allowed only small: at most 4 columns, short cells, standard Markdown pipe syntax with a header row. They are shown as one line per row ("header: value · header: value"), so prefer few columns.',
  '- No emoji or decorative symbols (they do not render). Use only letters, digits and basic punctuation.',
  '- Lead with the answer in the first sentence, then the explanation. Length is whatever the question needs.',
  '- Short paragraphs of 1-3 sentences separated by one blank line. Lists: one item per line starting with "- " or "1. ".',
  '- Code, commands or file paths: write them inline as plain text, one per line, without fences.',
].join('\n')

const MARKDOWN = /```|\*\*|__|^#{1,6}\s|^[ \t]*[-*_]{3,}[ \t]*$|`|\[[^\]]+\]\([^)]+\)|\p{Extended_Pictographic}/mu
export const glassesViolation = text => MARKDOWN.test(String(text ?? ''))

// The glasses font is proportional, so columns can't line up: a table becomes one line per row, each cell
// labelled with its header ("Name: a · Size: 2"). Tables without a |---| row are left as-is.
const TABLE = /^[ \t]*\|.*\|[ \t]*\n[ \t]*\|?[ \t:|-]*-{2,}[ \t:|-]*\n(?:[ \t]*\|.*\|[ \t]*(?:\n|$))*/gm
const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
function table(block) {
  const [head, , ...rows] = block.trimEnd().split('\n')
  const h = cells(head)
  return rows.map(r => '- ' + cells(r).map((c, i) => (h[i] ? `${h[i]}: ${c}` : c)).join(' · ')).join('\n') + '\n'
}

export function glassesText(t) {
  return String(t ?? '')
    .replace(/```[^\n]*\n?/g, '')
    .replace(TABLE, table)
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, '')
    .replace(/^([ \t]*)[*+][ \t]+/gm, '$1- ')
    .replace(/\*\*|__|`/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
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
    case 'Stop': return { status: 'done', line: p.last_assistant_message ? `◀ ${glassesText(p.last_assistant_message).slice(0, 3000)}` : 'Done' }
    case 'SessionEnd': return { status: 'ended', line: 'Session ended' }
    default: return { status: null, line: clip(p.hook_event_name ?? 'event') }
  }
}
