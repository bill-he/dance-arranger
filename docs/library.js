import { $, el, label, linkText, pad, partNumber, stances, tell } from './ui.js'
import { fileId, localMedia } from './media.js'

export function createLibrary(clips, moves, actions) {
  const { dragStart, open, add, fill, refresh } = actions
  const filters = ['source', 'search', 'startStance', 'endStance']
  const grid = $('grid')
  let visible = [],
    hoverTimer,
    hoverVideo
  function stopHover() {
    clearTimeout(hoverTimer)
    if (!hoverVideo) return
    hoverVideo.pause()
    hoverVideo.parentElement.remove()
    hoverVideo.removeAttribute('src')
    hoverVideo.load()
    hoverVideo = null
  }
  function hover(still, clip) {
    stopHover()
    hoverTimer = setTimeout(() => {
      if (!still.isConnected || !still.matches(':hover') || $('modal').open) return
      const frame = el('span', undefined, 'hoverClip')
      const v = (hoverVideo = el('video'))
      frame.append(v)
      still.firstElementChild.after(frame)
      v.muted = true
      v.playsInline = true
      v.loop = true
      v.src = clip.video
      v.onplaying = () => frame.classList.add('playing')
      v.ontimeupdate = () => {
        if (v.duration) frame.style.setProperty('--played', v.currentTime / v.duration)
      }
      v.play().catch(() => {})
    }, 200)
  }
  function cardFor(clip) {
    const card = el('article', undefined, 'card')
    card.dataset.id = clip.id
    card.draggable = true
    card.ondragstart = (e) => {
      stopHover()
      dragStart(e, { id: clip.id })
    }
    const preview = el('button', undefined, 'photo')
    const still = el('span', undefined, 'still'),
      img = el('img')
    img.src = clip.thumb
    img.alt = ''
    img.draggable = false
    still.append(img, el('span', label(clip), 'tag'), el('i', '▶'))
    still.onpointerenter = (e) => {
      if (e.pointerType === 'mouse' && !e.buttons) hover(still, clip)
    }
    still.onpointerleave = still.onpointercancel = stopHover
    if (clip.link) still.append(el('span', clip.link.kind + ' ' + partNumber(clip), 'linkTag'))
    const info = el('span', undefined, 'info')
    info.append(el('b', clip.title), el('span', stances(clip), 'pair'))
    preview.append(still, info)
    preview.setAttribute('aria-label', 'Preview ' + clip.title)
    preview.setAttribute('aria-haspopup', 'dialog')
    preview.onclick = () => {
      stopHover()
      open(clip)
    }
    preview.title = [clip.title, stances(clip), linkText(clip)].filter(Boolean).join(' · ')
    const button = el('button', '+', 'addClip')
    button.title = 'Add ' + clip.title + ' and play'
    button.setAttribute('aria-label', button.title)
    button.onclick = () => add(clip.id)
    card.append(preview, button)
    return card
  }
  function render(plan, selected) {
    const { start, end } = moves.span(selected, plan.slots)
    const source = $('source').value,
      text = $('search').value.trim().toLowerCase()
    const first = $('startStance').value,
      last = $('endStance').value
    const entry = first === 'previous' ? clips.get(plan.slots[start - 1])?.endStance : first
    const list = [...clips.values()].filter((clip) => {
      if (source && clip.source !== source) return false
      if (
        ![clip.title, clip.startStance, clip.endStance, linkText(clip)]
          .join(' ')
          .toLowerCase()
          .includes(text)
      )
        return false
      const ids = moves.ids(clip.id)
      const a = clips.get(ids[0]).startStance,
        b = clips.get(ids.at(-1)).endStance
      if (entry && entry !== a) return false
      if (last === 'same') return a && a === b
      if (last === 'next') {
        const next = clips.get(plan.slots[start + ids.length])?.startStance
        return start + ids.length <= plan.slots.length && (!next || next === b)
      }
      return !last || last === b
    })
    $('setLabel').textContent =
      end - start > 1 ? 'Sets ' + pad(start + 1) + '–' + pad(end) : 'Set ' + pad(start + 1)
    $('cue').textContent = plan.locks[selected]
      ? 'Locked · Tap the padlock to edit'
      : 'Preview a clip or tap + to place it'
    $('total').textContent = list.length + ' / ' + clips.size
    $('fill').disabled = !list.length || plan.locks.every(Boolean)
    if (!list.length) {
      stopHover()
      const empty = el('div', undefined, 'noMatches')
      const reset = el('button', 'Clear filters')
      reset.onclick = () => {
        for (const id of filters) $(id).value = ''
        refresh()
      }
      empty.append(
        el(
          'p',
          source === 'local' && !hasLocalVideos()
            ? 'Choose + Videos to add your own clips.'
            : 'No clips match these filters.',
        ),
        reset,
      )
      grid.replaceChildren(empty)
    } else if (list.length !== visible.length || list.some((item, i) => item !== visible[i])) {
      stopHover()
      grid.replaceChildren(...list.map(cardFor))
      grid.scrollTop = 0
    }
    visible = list
    for (const card of grid.querySelectorAll('.card')) {
      const chosen = plan.slots.slice(start, end).includes(card.dataset.id)
      card.classList.toggle('used', chosen)
      const button = card.querySelector('.addClip')
      button.setAttribute('aria-current', String(chosen))
      button.disabled = plan.locks[selected]
    }
  }

  const hasLocalVideos = () => [...clips.values()].some((c) => c.source === 'local')
  for (const id of filters) $(id).addEventListener(id === 'search' ? 'input' : 'change', refresh)
  window.addEventListener('blur', stopHover)
  $('fill').onclick = () => fill(visible)
  $('fill').title = 'Fill from set 1 with the visible clips'
  $('addVideos').onclick = () => $('videos').click()
  $('videos').onchange = async (event) => {
    const files = Array.from(event.target.files)
    event.target.value = ''
    $('addVideos').disabled = true
    let failed = 0
    try {
      for (const file of files) {
        if (clips.has(fileId(file))) continue
        try {
          const clip = await localMedia(file, 'video')
          clips.set(clip.id, clip)
        } catch {
          failed++
        }
      }
      if (hasLocalVideos()) {
        for (const id of filters) $(id).value = ''
        $('source').value = 'local'
        refresh()
      }
      tell(
        failed
          ? failed + ' video(s) could not be opened. Try MP4 or WebM.'
          : 'Each video fits one set of eight counts.',
      )
    } finally {
      $('addVideos').disabled = false
    }
  }
  return { render }
}
