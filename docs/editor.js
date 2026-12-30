import { $, el, tell } from './ui.js'
import { moves, newPlan, historyFor, readPlan, checkLocks } from './sequence.js'
import { demoClips } from './media.js'
import { createPlayer } from './player.js'
import { createStrip } from './strip.js'
import { createLibrary } from './library.js'
import { dialogs } from './dialogs.js'

const demo = demoClips()
const clips = new Map(demo.map((c) => [c.id, c]))
const tracks = new Map()
const edit = moves(clips)
let plan = newPlan(demo.map((c) => c.id))
let selected = 0,
  drag = null
const history = historyFor(plan)
const player = createPlayer(clips, tracks, edit, select)
const modal = dialogs(player, tracks)
const strip = createStrip(clips, edit, { choose, dragStart, dragged: () => drag, drop, toggleLock })
const library = createLibrary(clips, edit, {
  dragStart,
  add: put,
  fill,
  refresh: () => library.render(plan, selected),
  open: (clip) => modal.preview(clip, plan, selected, put),
})

function select(i) {
  selected = i
  strip.mark(plan, i)
  library.render(plan, i)
}
function choose(index, play = false) {
  player.stop()
  player.go(index)
  if (play) playSelected()
}
function playSelected() {
  player.play()
  const stage = $('stage').getBoundingClientRect()
  if (stage.top < 0 || stage.bottom > innerHeight) $('deck').scrollIntoView({ block: 'start' })
}
function render(index, keepTime = false) {
  $('undo').disabled = !history.canUndo
  $('redo').disabled = !history.canRedo
  $('blend').value = plan.opacity
  strip.render(plan)
  player.load(plan)
  if (keepTime) select(index)
  else choose(index)
}

// Validate the whole edit before touching the player or recording undo state.
// Replacing a whole plan is explicit and can itself be undone.
function apply(candidate, index = selected, { opening = false, keepTime = false } = {}) {
  if (!opening) checkLocks(plan, candidate)
  const next = readPlan(candidate, clips, tracks)
  history.record(next, selected, index)
  plan = next
  render(index, keepTime)
}
function attempt(fn) {
  try {
    fn()
  } catch (error) {
    tell(error.message)
  }
}
function step(direction) {
  if (direction < 0 ? !history.canUndo : !history.canRedo) return
  const state = history.step(direction)
  plan = state.plan
  render(state.selected)
}
function toggleLock(i) {
  const { start, end } = edit.group(plan, i)
  const locks = plan.locks.slice()
  locks.fill(!locks[i], start, end)
  apply({ ...plan, locks }, selected, { keepTime: true })
}

function put(id, overlay = false, index = selected, play = true) {
  attempt(() => {
    const { start } = edit.span(index, overlay ? plan.layers : plan.slots)
    const placed = edit.place(plan, index, edit.ids(id), overlay)
    apply(overlay ? placed : edit.replace(plan, placed.slots), start)
    if (id && play && !overlay) playSelected()
  })
}
function fill(list) {
  attempt(() => {
    const slots = []
    const seen = new Set()
    for (const clip of list) {
      const ids = edit.ids(clip.id)
      if (seen.has(ids[0])) continue
      if (slots.length + ids.length > plan.slots.length) break
      slots.push(...ids)
      seen.add(ids[0])
    }
    while (slots.length < plan.slots.length) slots.push(null)
    if (!list.length) {
      const layers = plan.layers.map((id, i) => (plan.locks[i] ? id : null))
      apply({ ...edit.bulk(plan, slots), layers }, 0)
    } else apply(edit.bulk(plan, slots), 0)
  })
}
function reorder(from, to) {
  if (to < 0 || to >= plan.slots.length) return
  attempt(() => {
    const result = edit.swap(plan, from, to)
    apply(result.plan, result.selected)
  })
}
function dragStart(event, item) {
  player.stop()
  drag = item
  event.dataTransfer.effectAllowed = item.id ? 'copy' : 'move'
  event.dataTransfer.setData('text/plain', 'Dance clip')
}
function drop(i) {
  const item = drag
  drag = null
  if (!item) return
  if (item.id) put(item.id, false, i, false)
  else reorder(item.from, i)
}
document.addEventListener('dragend', () => {
  drag = null
  document.querySelectorAll('.over').forEach((node) => node.classList.remove('over'))
})

$('moveTo').onchange = (event) => {
  if (!event.target.value) return
  const to = Number(event.target.value)
  attempt(() => apply(edit.move(plan, selected, to), to))
  event.target.selectedIndex = 0
}
$('earlier').onclick = () => reorder(selected, edit.group(plan, selected).start - 1)
$('later').onclick = () => reorder(selected, edit.group(plan, selected).end)
$('remove').onclick = () => put(null)
$('clear').onclick = () => fill([])
$('reset').onclick = () => fill(demo)
$('undo').onclick = () => step(-1)
$('redo').onclick = () => step(1)
$('left').onclick = () => $('strip').scrollBy({ left: -460, behavior: 'smooth' })
$('right').onclick = () => $('strip').scrollBy({ left: 460, behavior: 'smooth' })
$('blend').oninput = () => ($('ghost').style.opacity = $('blend').value)
$('blend').onchange = () =>
  apply({ ...plan, opacity: Number($('blend').value) }, selected, { keepTime: true })
$('unlayer').onclick = () => put(null, true)
$('settings').onclick = () =>
  modal.settings(plan, (next) => apply(next, Math.min(selected, next.slots.length - 1)))
$('stageNote').onclick = () => {
  const index = player.current
  modal.note(plan.notes[index], index, (text) => {
    const notes = plan.notes.slice()
    notes[index] = text
    apply({ ...plan, notes }, selected, { keepTime: true })
  })
}

$('export').onclick = () => {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' })
  const a = el('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'dance-plan.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
$('open').onclick = () => $('file').click()
$('file').onchange = async (event) => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  try {
    if (file.size > 500000) throw Error('This file is too large for a plan.')
    apply(JSON.parse(await file.text()), 0, { opening: true })
    tell('Opened plan')
  } catch (error) {
    tell(error instanceof SyntaxError ? 'Choose a valid JSON plan.' : error.message)
  }
}

window.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented || e.target.isContentEditable || $('modal').open) return
  if (e.target.matches('textarea,input:not([type=range])')) return
  if (e.metaKey || e.ctrlKey) {
    const key = e.key.toLowerCase()
    if (!e.altKey && (key === 'z' || (key === 'y' && e.ctrlKey && !e.shiftKey))) {
      e.preventDefault()
      step(e.shiftKey || key === 'y' ? 1 : -1)
    }
    return
  }
  if (e.key === 'Escape' || e.key === 'Backspace') {
    if (e.repeat || e.altKey || e.shiftKey || drag || document.fullscreenElement) return
    if ($('deck').classList.contains('big')) return $('deck').classList.remove('big')
    if (
      e.target.tagName === 'SELECT' &&
      CSS.supports('selector(select:open)') &&
      e.target.matches(':open')
    )
      return
    e.preventDefault()
    if (plan.slots[selected]) put(null)
    return
  }
  if (e.target.matches('input,select') || (e.target.tagName === 'BUTTON' && e.key === ' ')) return
  if (e.key === ' ') {
    e.preventDefault()
    player.toggle()
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    player.skip(e.key === 'ArrowLeft' ? -1 : 1)
  }
})
render(0)
