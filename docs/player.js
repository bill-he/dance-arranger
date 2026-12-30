import { $, el, pad, stamp, stances, tell } from './ui.js'
import { clipTiming, timeline } from './sequence.js'
import { metronome } from './media.js'

// The soundtrack is the clock. One video plays while the other preloads the
// next move. The comparison layer follows the same count independently.
export function createPlayer(clips, tracks, moves, select) {
  const audio = $('song'),
    players = [$('first'), $('second')],
    ghost = $('ghost')
  let plan,
    rows,
    duration,
    clockUrl,
    animation,
    loop = false,
    active = 0,
    current = -1
  const speed = () => Number($('speed').value)
  const counts = Array.from({ length: 8 }, (_, i) => el('b', i + 1))
  $('counts').replaceChildren(...counts)

  function load(next) {
    const clockChanged =
      !plan ||
      plan.track !== next.track ||
      (!next.track && (plan.bpm !== next.bpm || plan.slots.length !== next.slots.length))
    plan = next
    rows = timeline(plan)
    duration = rows.at(-1).end
    const track = tracks.get(plan.track)
    if (clockChanged) {
      stop()
      if (clockUrl) URL.revokeObjectURL(clockUrl)
      clockUrl = track ? null : metronome(plan.bpm, rows.length)
      audio.src = track?.url ?? clockUrl
      audio.defaultPlaybackRate = audio.playbackRate = speed()
    }
    $('trackName').textContent = track?.title ?? 'Practice clicks'
    $('amount').textContent = plan.bpm + ' BPM · ' + rows.length + ' eights'
    $('duration').textContent = stamp(duration)
    $('seek').max = duration
    sync(Math.min(audio.currentTime, duration - 0.001), true)
  }

  function prepare(video, clip) {
    if (!clip || video.dataset.clip === clip.id) return
    video.pause()
    video.dataset.clip = clip.id
    video.poster = clip.thumb
    video.src = clip.video
    video.load()
  }
  function follow(video, clip, time, beat, force) {
    if (video.readyState < 1) return
    const { rate, wanted } = clipTiming(clip, rows[current], time, beat)
    const target = Math.max(0, Math.min(video.duration - 0.04, wanted))
    const delta = target - video.currentTime
    // Seek on a cut or a large drift. Correct small drifts by nudging speed.
    if (force || (!video.seeking && Math.abs(delta) > 0.105)) {
      if (Math.abs(delta) > 0.012) video.currentTime = target
    }
    if (audio.paused) {
      video.pause()
      return
    }
    const adjust = Math.abs(delta) > 0.025 && Math.abs(delta) <= 0.105 ? delta * 0.42 : 0
    const multiplier = Math.min(4, Math.max(0.125, rate * speed() + adjust))
    if (Math.abs(video.playbackRate - multiplier) > 0.005) video.playbackRate = multiplier
    if (video.paused && !video.ended) video.play().catch(() => {})
  }

  function stage(clip, overlay) {
    const id = current + 1,
      note = plan.notes[current]
    $('here').textContent = 'Set ' + pad(id)
    $('clipName').textContent = clip?.title ?? 'Set ' + pad(id)
    $('stageStances').textContent = clip ? stances(clip) : ''
    $('empty').hidden = !!clip
    $('empty').textContent = 'Set ' + pad(id) + ' · Choose a clip'
    $('stage').classList.toggle('withNotes', plan.notes.some(Boolean))
    $('noteText').textContent = note || 'Add note'
    const button = $('stageNote')
    button.setAttribute('aria-label', (note ? 'Edit' : 'Add') + ' note for set ' + id)
    button.title = note || 'Add a rehearsal note'
    button.classList.toggle('noted', !!note)
    button.classList.toggle('centerNote', !!note && !clip)
    $('empty').classList.toggle('hasNote', !!note && !clip)
    if (clip) {
      if (players[active].dataset.clip !== clip.id) active = 1 - active
      prepare(players[active], clip)
      const next = clips.get(plan.slots[current + 1])
      if (next?.id !== clip.id) prepare(players[1 - active], next)
    }
    players.forEach((v, i) => {
      const on = !!clip && i === active
      if (!on) v.pause()
      v.classList.toggle('on', on)
    })
    ghost.hidden = !overlay
    if (overlay) {
      prepare(ghost, overlay)
      ghost.style.opacity = plan.opacity
    } else ghost.pause()
    const { start, end } = moves.group(plan, current)
    $('loop').textContent = end - start > 1 ? 'Loop ' + (end - start) : 'Loop'
    for (const node of $('strip').children)
      node.classList.toggle('playing', Number(node.dataset.slot) === current)
    const row = rows[current]
    $('ratio').textContent = clip
      ? ((clip.seconds / (row.end - row.time)) * speed()).toFixed(2) + '× video'
      : ''
  }

  function sync(time, force = false) {
    const index = Math.max(
      0,
      rows.findLastIndex((row) => row.time <= time + 0.00001),
    )
    const beat = Math.max(
      0,
      Math.min(
        7,
        rows[index].beats.findLastIndex((t) => t <= time + 0.00001),
      ),
    )
    const cut = current !== index || force
    current = index
    const clip = clips.get(plan.slots[index]),
      overlay = clips.get(plan.layers[index])
    if (cut) stage(clip, overlay)
    if (!counts[beat].classList.contains('lit'))
      counts.forEach((node, i) => node.classList.toggle('lit', i === beat))
    if (clip) follow(players[active], clip, time, beat, cut)
    if (overlay) follow(ghost, overlay, time, beat, cut)
    $('seek').value = time
    $('elapsed').textContent = stamp(time)
  }
  function seek(time, retarget = true) {
    const t = Math.min(duration - 0.012, Math.max(0, time))
    audio.currentTime = t
    sync(t, true)
    if (retarget) select(current)
  }
  function tick() {
    if (audio.paused) return
    const t = audio.currentTime
    const { start, end } = moves.group(plan, current)
    if (loop && t >= rows[end - 1].end - 0.006) seek(rows[start].time, false)
    else if (t >= duration - 0.01) {
      stop()
      seek(duration, false)
      return
    } else sync(t)
    animation = requestAnimationFrame(tick)
  }
  function playing(on) {
    $('symbol').setAttribute('d', on ? 'M5 4H10V20H5Z M14 4H19V20H14Z' : 'M6 3L21 12L6 21Z')
    $('play').setAttribute('aria-label', on ? 'Pause' : 'Play')
  }
  function stop() {
    cancelAnimationFrame(animation)
    audio.pause()
    for (const video of [...players, ghost]) video.pause()
    playing(false)
  }
  async function play() {
    if (audio.currentTime >= duration - 0.06) seek(0)
    try {
      await audio.play()
      if (audio.paused) return
      playing(true)
      cancelAnimationFrame(animation)
      tick()
    } catch (error) {
      if (error.name !== 'AbortError') tell('Could not play this soundtrack.')
    }
  }
  function toggle() {
    audio.paused ? play() : stop()
  }
  function skip(n) {
    seek(rows[Math.min(rows.length - 1, Math.max(0, current + n))].time)
  }
  $('play').onclick = toggle
  $('previous').onclick = () => skip(-1)
  $('next').onclick = () => skip(1)
  $('stage').onclick = (e) => {
    if (!e.target.closest('button')) toggle()
  }
  $('full').onclick = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    const deck = $('deck')
    if (deck.requestFullscreen) {
      try {
        await deck.requestFullscreen()
        return
      } catch {}
    }
    deck.classList.toggle('big')
  }
  $('loop').onclick = () => {
    loop = !loop
    $('loop').setAttribute('aria-pressed', String(loop))
  }
  $('seek').oninput = (e) => seek(Number(e.target.value))
  $('speed').onchange = () => {
    audio.playbackRate = speed()
    sync(audio.currentTime, true)
  }
  audio.onended = () => {
    if (loop) {
      seek(rows[moves.group(plan, current).start].time, false)
      play()
    } else stop()
  }
  audio.onpause = () => {
    if (audio.paused) stop()
  }
  audio.onerror = () => tell('This soundtrack could not load.')
  for (const video of [...players, ghost]) {
    video.onloadeddata = () => {
      if (plan && (video === players[active] || video === ghost))
        sync(Math.min(audio.currentTime, duration - 0.001), true)
    }
    video.onerror = () => tell('Could not play a clip. Check the video format.')
  }
  return {
    load,
    play,
    stop,
    toggle,
    skip,
    go: (index) => seek(rows[index].time),
    get current() {
      return current
    },
  }
}
