import { $, el, pad, stances, linkText } from './ui.js'
import { fileId, localMedia } from './media.js'
import { resize, MAX_NOTE } from './sequence.js'

export function dialogs(player, tracks) {
  const dialog = $('modal'),
    area = $('content')
  function show(title, ...nodes) {
    player.stop()
    $('modalTitle').textContent = title
    area.replaceChildren(...nodes)
    dialog.showModal()
  }
  function action(text, fn, style) {
    const b = el('button', text, style)
    b.onclick = () => {
      dialog.close()
      fn()
    }
    return b
  }
  $('close').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.open) return
    const video = area.querySelector('video')
    if (video) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    area.replaceChildren()
  }

  function preview(clip, plan, index, put) {
    const video = el('video')
    video.playsInline = true
    video.controls = true
    video.loop = true
    video.src = clip.video
    video.poster = clip.thumb
    const bar = el('div', undefined, 'bar')
    if (plan.locks[index]) bar.append(el('p', 'Unlock this set to change it.', 'flag'))
    else {
      bar.append(action('Add to set ' + pad(index + 1) + ' & play', () => put(clip.id), 'primary'))
      if (plan.slots[index]) bar.append(action('Overlay', () => put(clip.id, true)))
    }
    const info = el(
      'p',
      stances(clip) + (clip.link ? ' · ' + linkText(clip) + ' move together' : ''),
    )
    show(clip.title, video, info, bar)
    video.playbackRate = Number($('speed').value)
    video.play().catch(() => {})
  }

  function note(original, index, finish) {
    const form = el('form'),
      box = el('textarea'),
      bar = el('div', undefined, 'bar')
    form.id = 'noteForm'
    box.rows = 4
    box.maxLength = MAX_NOTE
    box.value = original
    box.placeholder = 'Add a cue for this part of the dance…'
    box.setAttribute('aria-label', 'Rehearsal note')
    const done = el('button', 'Done', 'primary'),
      count = el('span', '', 'hint')
    done.type = 'submit'
    box.oninput = () => {
      count.textContent = box.value.length + ' / ' + box.maxLength
    }
    box.oninput()
    if (original) {
      const remove = action('Remove note', () => finish(''))
      remove.type = 'button'
      bar.append(remove)
    }
    bar.append(count, done)
    form.append(
      box,
      el(
        'p',
        'Notes stay with this set when you move a clip. Downloading a plan includes your notes.',
        'hint',
      ),
      bar,
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      dialog.close()
      finish(box.value.trim())
    }
    box.onkeydown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        form.requestSubmit()
      }
    }
    show('Set ' + pad(index + 1) + ' · Rehearsal note', form)
    box.focus()
    box.setSelectionRange(original.length, original.length)
  }

  function settings(plan, apply) {
    const form = $('trackForm').content.firstElementChild.cloneNode(true)
    show('Music & tempo', form)
    const track = $('track'),
      music = $('music'),
      bpm = $('bpm'),
      sets = $('sets'),
      problem = $('problem')
    for (const item of tracks.values()) track.add(new Option(item.title, item.id))
    track.value = plan.track ?? ''
    bpm.value = plan.bpm
    sets.value = plan.slots.length
    track.onchange = () => {
      music.value = ''
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      const submit = form.querySelector('button')
      submit.disabled = true
      problem.textContent = ''
      try {
        const file = music.files[0]
        const id = file ? fileId(file) : track.value || null
        if (file && !tracks.has(id)) tracks.set(id, await localMedia(file, 'audio'))
        if (!form.isConnected || !dialog.open) return
        const next = resize(plan, sets.valueAsNumber)
        next.track = id
        next.bpm = bpm.valueAsNumber
        if (id) {
          const max = Math.floor(((tracks.get(id).duration + 0.001) * next.bpm) / 480)
          if (next.slots.length > max)
            throw Error(
              'This track fits ' +
                max +
                ' full sets at this tempo. Reduce the set count or choose a longer track.',
            )
        }
        apply(next)
        dialog.close()
      } catch (error) {
        problem.textContent = error.message
      } finally {
        submit.disabled = false
      }
    }
  }

  $('help').onclick = () => {
    const list = el('div')
    for (const [title, text] of [
      [
        'Start with Play.',
        'The two dots trace partner paths. Each set lasts eight counts. Loop repeats the move on screen.',
      ],
      [
        'Try your own music.',
        'Music & tempo lets you set the BPM, number of sets and an optional soundtrack. Count one starts at zero. Use a recording with a steady beat.',
      ],
      [
        'Add moves.',
        'Select a set, then tap + on a clip. Use + Videos to add files from your device, one trimmed eight-count move per file. Tap a thumbnail for the original audio or to overlay a second move.',
      ],
      [
        'Arrange.',
        'Drag sets to swap them or use Move to shift them along. Linked parts move and lock together. The padlock protects a set from edits. Use in order fills the timeline from the filtered list.',
      ],
      [
        'Match positions.',
        'A rust exclamation mark flags a stance mismatch. Filter by start and finish to find a match. Only the example clips have stance labels.',
      ],
      [
        'Add notes.',
        'The note button follows the set on screen. The selection for adding clips stays put until you select a set or seek.',
      ],
      [
        'Shortcuts.',
        'Space plays or pauses. Arrow keys skip sets. Escape or Backspace removes the selected move. Use Ctrl or ⌘ with Z to undo and Shift+Z to redo.',
      ],
      [
        'Keep your work.',
        'There is no autosave. Download plan keeps your sequence, notes, settings and file names in a JSON file. To reopen it, add the same videos and music first. Media stays on your device.',
      ],
    ]) {
      const p = el('p')
      p.append(el('b', title + ' '), text)
      list.append(p)
    }
    show('Arranging your dance', list)
  }
  return { note, settings, preview }
}
