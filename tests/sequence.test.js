import test from 'node:test'
import assert from 'node:assert/strict'
import { demoClips } from '../docs/media.js'
import {
  newPlan,
  moves,
  historyFor,
  readPlan,
  resize,
  timeline,
  clipTiming,
  checkLocks,
} from '../docs/sequence.js'

const clips = new Map(demoClips().map((clip) => [clip.id, clip]))
const edit = moves(clips)
const original = () => newPlan([...clips.keys()])
const read = (plan) => readPlan(plan, clips, new Map())

test('a plan round-trips as data without unrelated fields or media URLs', () => {
  const plan = original()
  plan.notes[0] = 'Step on one'
  plan.layers[0] = '02'
  plan.opacity = 0.65
  plan.locks[0] = true
  const parsed = read(JSON.parse(JSON.stringify({ ...plan, unused: 'discard' })))
  assert.deepEqual(parsed, plan)
  parsed.notes[0] = ''
  assert.equal(plan.notes[0], 'Step on one')
})

test('reject malformed plans, unrecognized media and illegal overlays', () => {
  const p = original()
  for (const patch of [
    { version: 2 },
    { bpm: null },
    { opacity: 2 },
    { track: 'missing' },
    { notes: [] },
    { notes: p.notes.with(2, 'x'.repeat(281)) },
    { slots: p.slots.with(2, null) },
    { slots: p.slots.with(0, 'missing') },
    { locks: p.locks.with(2, true) },
    { slots: p.slots.with(0, null), layers: p.layers.with(0, '01') },
  ]) {
    assert.throws(() => read({ ...p, ...patch }))
  }
  assert.throws(
    () => readPlan({ ...p, track: 'song' }, clips, new Map([['song', { duration: 39 }]])),
    /short/,
  )
})

test('linked base moves and overlapping overlays move together, leaving notes in place', () => {
  const plan = original()
  plan.layers.splice(3, 2, '03', '04')
  plan.notes[2] = 'Turn'
  assert.deepEqual(edit.group(plan, 4), { start: 2, end: 5 })
  const result = read(edit.move(plan, 3, 0))
  assert.deepEqual(result.slots.slice(0, 3), ['03', '04', '05'])
  assert.deepEqual(result.layers.slice(0, 3), [null, '03', '04'])
  assert.equal(result.notes[2], 'Turn')
  assert.deepEqual(plan, read(plan))
})

test('replacing part of a linked move also removes affected overlays', () => {
  const plan = original()
  plan.layers.splice(1, 2, '03', '04')
  const placed = edit.place(plan, 3, ['06'])
  const result = read(edit.replace(plan, placed.slots))
  assert.deepEqual(result.slots.slice(2, 4), ['06', null])
  assert.ok(result.layers.every((x) => x === null))
  assert.throws(() => edit.place(plan, 7, edit.ids('04')), /consecutive/)
})

test('bulk changes preserve locks and indirect shifts cannot move a locked clip', () => {
  const plan = original()
  plan.locks[1] = true
  assert.throws(() => edit.move(plan, 0, 6), /locked/)
  const swapped = edit.swap(plan, 0, 3)
  assert.throws(() => checkLocks(plan, swapped.plan), /Unlock/)
  const cleared = read(
    edit.bulk(
      plan,
      plan.slots.map(() => null),
    ),
  )
  assert.deepEqual(cleared.slots.filter(Boolean), ['02'])
  assert.throws(() => resize(plan, 1), /Unlock/)
})

test('swapping unequal groups follows the dragged move in either direction', () => {
  const p = original()
  const result = edit.swap(p, 0, 2)
  assert.equal(result.selected, 3)
  assert.deepEqual(read(result.plan).slots.slice(0, 4), ['03', '04', '02', '01'])
  assert.deepEqual(edit.swap(result.plan, 3, 0).plan, p)
})

test('resize creates empty sets and rejects a cut through a linked move', () => {
  const p = original()
  const longer = read(resize(p, 10))
  assert.deepEqual(longer.slots.slice(8), [null, null])
  assert.throws(() => read(resize(p, 3)), /linked/)
  assert.throws(() => resize(p, 0))
})

test('undo and redo restore notes, locks and selection and discard abandoned edits', () => {
  const plan = original(),
    history = historyFor(plan)
  const next = { ...plan, notes: plan.notes.with(1, 'Turn'), locks: plan.locks.with(1, true) }
  history.record(next, 1, 3)
  assert.deepEqual(history.step(-1), { plan, selected: 1 })
  assert.deepEqual(history.step(1), { plan: next, selected: 3 })
  history.step(-1)
  history.record(original(), 1, 1)
  assert.ok(history.canRedo)
  history.record({ ...plan, bpm: 120 }, 1, 1)
  assert.ok(!history.canRedo)
})

test('the oldest retained edit stays undoable after branching', () => {
  const plan = original(),
    history = historyFor(plan)
  for (let i = 0; i < 65; i++) history.record({ ...plan, bpm: 100 + i }, 0, 0)
  for (let i = 0; i < 60; i++) history.step(-1)
  assert.ok(!history.canUndo)
  history.record({ ...plan, bpm: 80 }, 0, 0)
  assert.equal(history.step(-1).plan.bpm, 104)
})

test('video timing follows each source beat, including uneven intervals', () => {
  const rows = timeline(original())
  assert.equal(rows.at(-1).end, 40)
  assert.equal(rows[2].time, rows[1].end)
  const clip = { beats: [0, 1, 1.5, 2, 3, 4, 5, 6, 7] }
  assert.deepEqual(clipTiming(clip, rows[1], 5.9375, 1), { rate: 0.8, wanted: 1.25 })
})
