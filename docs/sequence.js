// A slot is one eight-count phrase. Notes and locks stay at their musical
// positions. Clips and their overlays move together.
export const MAX_SETS = 64
export const MAX_NOTE = 280

export function timeline({ bpm, slots }) {
  const count = (i) => (i * 60) / bpm
  return slots.map((_, i) => ({
    time: count(8 * i),
    end: count(8 * i + 8),
    beats: Array.from({ length: 9 }, (_, j) => count(8 * i + j)),
  }))
}

// Use the source beat boundaries so clips can also have non-uniform timing.
export function clipTiming(clip, row, time, beat) {
  const rate = (clip.beats[beat + 1] - clip.beats[beat]) / (row.beats[beat + 1] - row.beats[beat])
  return { rate, wanted: clip.beats[beat] + Math.max(0, time - row.beats[beat]) * rate }
}

export function newPlan(ids) {
  return {
    version: 1,
    track: null,
    bpm: 96,
    slots: ids.slice(),
    layers: ids.map(() => null),
    locks: ids.map(() => false),
    notes: ids.map(() => ''),
    opacity: 0.4,
  }
}

// Import is data-only. Only known IDs from the current tab can select media.
export function readPlan(input, clips, tracks) {
  if (input?.version !== 1 || !Array.isArray(input.slots))
    throw Error('Choose a Dance arranger plan.')
  const { slots, layers, locks, notes, opacity, bpm, track } = input
  const size = slots.length
  const sized = (a) => Array.isArray(a) && a.length === size
  if (
    size < 1 ||
    size > MAX_SETS ||
    ![layers, locks, notes].every(sized) ||
    !locks.every((b) => typeof b === 'boolean') ||
    !notes.every((s) => typeof s === 'string' && s.length <= MAX_NOTE) ||
    !Number.isFinite(opacity) ||
    opacity < 0.1 ||
    opacity > 0.9 ||
    !Number.isFinite(bpm) ||
    bpm < 40 ||
    bpm > 240
  )
    throw Error('Invalid plan settings or sequence length.')
  if (track !== null && !tracks.has(track))
    throw Error('Choose the original file in Music & tempo first.')
  if (track !== null && tracks.get(track).duration + 0.001 < (size * 480) / bpm)
    throw Error('The soundtrack is too short for this plan.')
  if (layers.some((id, i) => id !== null && slots[i] === null))
    throw Error('An overlay needs a clip underneath.')
  for (const row of [slots, layers]) {
    row.forEach((id, i) => {
      if (id === null) return
      const clip = clips.get(id)
      if (!clip)
        throw Error('A video is missing. Add the original clips first, then open the plan again.')
      const group = clip.link?.ids
      if (!group) return
      const start = i - group.indexOf(id)
      if (group.some((part, j) => part !== row[start + j] || locks[start + j] !== locks[i]))
        throw Error('Keep linked sets together with the same lock.')
    })
  }
  return {
    version: 1,
    track,
    bpm,
    slots: slots.slice(),
    layers: layers.slice(),
    locks: locks.slice(),
    notes: notes.slice(),
    opacity,
  }
}

export function resize(plan, size) {
  if (!Number.isInteger(size) || size < 1 || size > MAX_SETS) throw Error('Invalid set count.')
  if (plan.locks.slice(size).some(Boolean)) throw Error('Unlock the sets past the new end first.')
  const fit = (array, empty) => Array.from({ length: size }, (_, i) => array[i] ?? empty)
  return {
    ...plan,
    slots: fit(plan.slots, null),
    layers: fit(plan.layers, null),
    notes: fit(plan.notes, ''),
    locks: fit(plan.locks, false),
  }
}

export function moves(clips) {
  const ids = (id) => clips.get(id)?.link?.ids ?? [id]
  function connected(track, i) {
    const group = clips.get(track[i])?.link?.ids
    if (!group) return false
    const part = group.indexOf(track[i])
    return part + 1 < group.length && group[part + 1] === track[i + 1]
  }
  // Overlapping groups on either track form a single movable unit.
  function span(i, ...tracks) {
    const joined = (j) => tracks.some((track) => connected(track, j))
    let start = i,
      end = i + 1
    while (joined(start - 1)) start--
    while (joined(end - 1)) end++
    return { start, end }
  }
  function place(plan, index, items, overlay = false) {
    const key = overlay ? 'layers' : 'slots'
    const track = plan[key].slice()
    const { start } = span(index, track)
    if (start + items.length > track.length)
      throw Error('This move needs ' + items.length + ' consecutive sets.')
    const { end } = span(start + items.length - 1, track)
    track.fill(null, start, end)
    track.splice(start, items.length, ...items)
    return { ...plan, [key]: track }
  }
  // Replacing a base clip clears any linked overlay that touched it.
  function replace(plan, slots) {
    const layers = plan.layers.slice()
    slots.forEach((id, i) => {
      if (id === plan.slots[i]) return
      const { start, end } = span(i, plan.layers)
      layers.fill(null, start, end)
    })
    return { ...plan, slots, layers }
  }
  function bulk(plan, slots) {
    return replace(
      plan,
      slots.map((id, i) => (plan.locks[i] ? plan.slots[i] : id)),
    )
  }
  function group(plan, i) {
    return span(i, plan.slots, plan.layers)
  }
  function canMove(plan, from, to) {
    const { start, end } = group(plan, from)
    const length = end - start
    if (to === start || to < 0 || to + length > plan.slots.length) return false
    if (plan.locks.slice(Math.min(start, to), Math.max(end, to + length)).some(Boolean))
      return false
    const cut = to < start ? to : to + length
    return !connected(plan.slots, cut - 1) && !connected(plan.layers, cut - 1)
  }
  function move(plan, from, to) {
    if (!canMove(plan, from, to))
      throw Error('Choose a destination outside a locked or linked move.')
    const { start, end } = group(plan, from)
    function shift(items) {
      const next = items.slice()
      const unit = next.splice(start, end - start)
      next.splice(to, 0, ...unit)
      return next
    }
    return { ...plan, slots: shift(plan.slots), layers: shift(plan.layers) }
  }
  function swap(plan, from, to) {
    const [a, b] = [group(plan, Math.min(from, to)), group(plan, Math.max(from, to))]
    if (a.start === b.start) return { plan, selected: from }
    if (
      plan.locks.slice(a.start, a.end).some(Boolean) ||
      plan.locks.slice(b.start, b.end).some(Boolean)
    )
      throw Error('Unlock these sets first.')
    function rearrange(items) {
      return [
        ...items.slice(0, a.start),
        ...items.slice(b.start, b.end),
        ...items.slice(a.end, b.start),
        ...items.slice(a.start, a.end),
        ...items.slice(b.end),
      ]
    }
    const selected = from < to ? b.end - (a.end - a.start) : a.start
    return {
      plan: { ...plan, slots: rearrange(plan.slots), layers: rearrange(plan.layers) },
      selected,
    }
  }
  return { ids, span, group, place, replace, bulk, move, swap, canMove }
}

export function checkLocks(before, after) {
  const index = before.locks.findIndex(
    (locked, i) =>
      locked && (before.slots[i] !== after.slots[i] || before.layers[i] !== after.layers[i]),
  )
  if (index !== -1) throw Error('Unlock set ' + (index + 1) + ' first.')
}

// Plans are immutable. A fresh edit after undo drops the redo branch.
export function historyFor(plan, limit = 60) {
  let here = 0
  const states = [{ plan, selected: 0 }]
  return {
    get canUndo() {
      return here > 0
    },
    get canRedo() {
      return here < states.length - 1
    },
    record(next, from, to) {
      if (JSON.stringify(next) === JSON.stringify(states[here].plan)) return
      states[here].selected = from
      states.splice(here + 1, Infinity, { plan: next, selected: to })
      if (states.length > limit + 1) states.shift()
      here = states.length - 1
    },
    step(direction) {
      here = Math.max(0, Math.min(states.length - 1, here + direction))
      return states[here]
    },
  }
}
