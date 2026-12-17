import {
  type EvenAppBridge,
  type EvenHubEvent,
  CreateStartUpPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  RebuildPageContainer,
  EventSourceType,
  OsEventTypeList,
  TextContainerProperty,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import type { Gesture, GlassesState, GlassesViewModel, Side } from './GlassesViewModel'

const GESTURE: Partial<Record<number, Gesture>> = {
  [OsEventTypeList.CLICK_EVENT]: 'tap',
  [OsEventTypeList.DOUBLE_CLICK_EVENT]: 'double',
  [OsEventTypeList.SCROLL_TOP_EVENT]: 'up',
  [OsEventTypeList.SCROLL_BOTTOM_EVENT]: 'down',
  [OsEventTypeList.LONG_PRESS_EVENT]: 'hold',
  [OsEventTypeList.LONG_PRESS_RELEASE_EVENT]: 'release',
}
// SDK mapping, confirmed on hardware (left double-tap reported source 3 = GLASSES_L).
const sideOf = (src?: EventSourceType): Side =>
  src === EventSourceType.TOUCH_EVENT_FROM_GLASSES_L ? 'L'
    : src === EventSourceType.TOUCH_EVENT_FROM_GLASSES_R || src === EventSourceType.TOUCH_EVENT_FROM_RING ? 'R' : undefined

// View: one full-screen text container updated in place; maps temple input to ViewModel gestures.
export function bindGlassesView(bridge: EvenAppBridge, vm: GlassesViewModel) {
  let started = false
  let shown = ''
  let queue = Promise.resolve()

  // Serialize SDK calls so updates never interleave.
  const run = (fn: () => Promise<unknown>) => { queue = queue.then(fn).then(() => {}, e => console.error(e)) }

  // The only layout: read-only text on top + a short native list of actions (input target). Same containers,
  // same place on every screen: the glasses keep a container's position across rebuilds.
  // Session list: one full-screen list, no header box. Own container id/name, since the glasses keep a
  // container's geometry across rebuilds.
  const listPage = (items: string[]) => ({
    containerTotalNum: 1,
    listObject: [new ListContainerProperty({
      xPosition: 0, yPosition: 0, width: 576, height: 288,
      borderWidth: 0, paddingLength: 4,
      containerID: 3, containerName: 'sessions', isEventCapture: 1,
      itemContainer: new ListItemContainerProperty({ itemCount: items.length, itemWidth: 560, isItemSelectBorderEn: 1, itemName: items }),
    })],
  })

  // Open session: the log alone, full screen, taking input so the firmware scrolls it.
  const textPage = () => ({
    containerTotalNum: 1,
    textObject: [new TextContainerProperty({
      xPosition: 0, yPosition: 0, width: 576, height: 288,
      borderWidth: 1, borderColor: 8, borderRadius: 0, paddingLength: 6,
      containerID: 4, containerName: 'log', content: ' ', isEventCapture: 1,
    })],
  })

  const page = (header: string, items: string[], scroll: boolean) => ({
    containerTotalNum: 2,
    textObject: [new TextContainerProperty({
      xPosition: 0, yPosition: 0, width: 576, height: 144,
      borderWidth: 1, borderColor: 8, borderRadius: 0, paddingLength: 6, // dim neon edge (DESIGN.md: quiet screens keep one edge)
      containerID: 1, containerName: 'header', content: header, isEventCapture: scroll ? 1 : 0,
    })],
    listObject: [new ListContainerProperty({
      xPosition: 0, yPosition: 144, width: 576, height: 144,
      borderWidth: 0, paddingLength: 4,
      containerID: 2, containerName: 'rows', isEventCapture: scroll ? 0 : 1,
      itemContainer: new ListItemContainerProperty({ itemCount: items.length, itemWidth: 560, isItemSelectBorderEn: 1, itemName: items }),
    })],
  })

  let shownItems = ''
  function render(s: GlassesState) {
    const items = `${s.scroll ? 1 : 0}${s.text ? 1 : 0}${s.items.join('\n')}` // capture target changes need a rebuild too
    if (s.text === shown && items === shownItems) return
    const rebuild = !started || items !== shownItems // list items can't be updated in place
    shown = s.text
    shownItems = items
    const full = !s.items.length // text only: the open session
    const fill = () => s.text && run(() => bridge.textContainerUpgrade(new TextContainerUpgrade(full ? { containerID: 4, containerName: 'log', content: s.text } : { containerID: 1, containerName: 'header', content: s.text })))
    if (!rebuild) return fill()
    const p = !s.text ? listPage(s.items) : full ? textPage() : page(' ', s.items, !!s.scroll) // text filled in place after: higher limit, safe for Korean bytes
    const first = !started
    started = true
    run(async () => {
      if (first) {
        const r = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(p))
        if (r !== 0) console.error('createStartUpPageContainer failed:', r)
      } else if (!await bridge.rebuildPageContainer(new RebuildPageContainer(p))) console.error('rebuildPageContainer failed')
    })
    fill()
  }

  // The same press can arrive twice: on sysEvent (knows left/right) and on textEvent/listEvent
  // (knows the list row). Hold each briefly and merge them into one input.
  let held: { g: Gesture; side: Side; index?: number } | null = null
  let lastSwipe = { g: '', at: 0 }
  let timer = 0
  const flush = () => { if (held) vm.input(held.g, held.side, held.index); held = null }
  bridge.onEvenHubEvent((e: EvenHubEvent) => {
    const sys = e.sysEvent
    // Diagnostic: which event and temple the glasses actually reported (shown on the session page).
    const raw = e.listEvent ? 'list' : e.textEvent ? 'text' : sys ? 'sys' : ''
    if (raw) vm.setDebug(`${raw} t${(sys ?? e.listEvent ?? e.textEvent)?.eventType ?? 0} s${sys?.eventSource ?? '-'}`)
    // CLICK (0) can arrive as undefined, also on sysEvent: a sysEvent with a temple but no type is a tap.
    const sg = sys ? GESTURE[sys.eventType ?? (sys.eventSource ? OsEventTypeList.CLICK_EVENT : -1)] : undefined
    if (sg === 'hold' || sg === 'release') return vm.input(sg, sideOf(sys!.eventSource)) // never duplicated, no delay
    const ev = e.listEvent ?? e.textEvent
    const g = sg ?? (ev ? GESTURE[ev.eventType ?? OsEventTypeList.CLICK_EVENT] : undefined) // CLICK (0) may arrive as undefined
    if (!g) return
    const side = sg ? sideOf(sys!.eventSource) : undefined
    if (g === 'up' || g === 'down') { // scroll: immediate; the same swipe may arrive twice within a few ms
      if (Date.now() - lastSwipe.at > 150 || lastSwipe.g !== g) vm.input(g, side)
      lastSwipe = { g, at: Date.now() }
      return
    }
    const index = e.listEvent ? e.listEvent.currentSelectItemIndex ?? 0 : undefined // row 0 may arrive as undefined
    if (held?.g === g) { held.side ??= side; held.index ??= index; return } // second half of the same press
    flush()
    held = { g, side, index }
    clearTimeout(timer)
    timer = window.setTimeout(flush, 120)
  })

  vm.subscribe(render) // first render creates the startup page exactly once
}
