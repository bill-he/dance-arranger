import { $, el, stamp, pad, stances, label, titleCase, linkText, partNumber } from './ui.js'
import { timeline } from './sequence.js'

export function createStrip(clips, moves, actions) {
  const byID = (id) => clips.get(id)
  const { choose, dragStart, drop, toggleLock, dragged } = actions
  function warning(seq, i) {
    const end = byID(seq[i - 1])?.endStance,
      start = byID(seq[i])?.startStance
    if (end && start && end !== start)
      return 'Set ' + pad(i) + ' ends ' + end + ' but set ' + pad(i + 1) + ' starts ' + start + '.'
    return ''
  }
  function render({ slots: seq, notes, layers, locks, bpm }) {
    const slots = timeline({ slots: seq, bpm })
    $('size').textContent = seq.filter(Boolean).length + ' / ' + seq.length
    const strip = $('strip'),
      x = strip.scrollLeft
    strip.replaceChildren()
    const conflicts = seq.map((_, i) => warning(seq, i))
    const move = $('moveTo')
    move.replaceChildren(new Option('Move to…', ''))
    slots.forEach((r, i) => {
      const c = byID(seq[i]),
        warn = conflicts[i],
        note = notes[i]
      move.add(new Option('Set ' + pad(i + 1) + ' · ' + (c?.title || 'Empty'), String(i)))
      const btn = el('div', undefined, 'slot' + (warn ? ' bad' : ''))
      btn.dataset.slot = i
      const pic = el('div', c ? '' : '+', 'shot')
      if (c) {
        const img = el('img')
        img.src = c.thumb
        img.alt = ''
        img.draggable = false
        pic.append(img)
      }
      pic.append(
        el(
          'em',
          pad(i + 1) + (layers[i] ? ' + ' + label(byID(layers[i])) : '') + (warn ? ' !' : ''),
        ),
      )
      if (c) pic.append(el('span', label(c) + ' · ' + stamp(r.time), 'meta'))
      if (c?.link) {
        btn.dataset.link = c.link.ids.join('-')
        pic.append(el('span', titleCase(c.link.kind) + ' ' + partNumber(c), 'linkTag'))
      }
      const play = el('button', undefined, 'setPlay'),
        lock = el('button', undefined, 'setLock')
      play.append(
        pic,
        el('b', c ? c.title : 'Add a clip'),
        el('p', c ? stances(c) : stamp(r.time) + ' · 8 counts'),
      )
      if (note) pic.append(el('span', '✎', 'noteMark'))
      play.title =
        (c
          ? c.title + ' · ' + stances(c) + ' · ' + (c.seconds / (r.end - r.time)).toFixed(2) + '×'
          : 'Empty set') + (warn ? ' · ' + warn : '')
      if (c?.link) play.title += ' · ' + linkText(c) + ' · Moves together'
      if (note) play.title += '\nNote · ' + note

      play.onclick = () => choose(i, !!c)
      play.ondragstart = (e) => dragStart(e, { from: i })
      lock.append($('lockIcon').content.cloneNode(true))
      lock.onclick = () => toggleLock(i)
      btn.append(play, lock)
      btn.ondragover = (e) => {
        const drag = dragged()
        if (!drag || locks[i]) return
        e.preventDefault()
        e.dataTransfer.dropEffect = drag.id ? 'copy' : 'move'
        btn.classList.add('over')
        const a = strip.getBoundingClientRect()
        if (e.clientX < a.left + 45) strip.scrollLeft -= 24
        if (e.clientX > a.right - 45) strip.scrollLeft += 24
      }
      btn.ondragleave = () => btn.classList.remove('over')

      btn.ondrop = (e) => {
        e.preventDefault()
        btn.classList.remove('over')
        drop(i)
      }
      strip.append(btn)
    })
    strip.scrollLeft = x
  }
  function showSet(index) {
    const strip = $('strip'),
      nodes = strip.children
    if (!nodes[index]) return
    const box = strip.getBoundingClientRect(),
      tile = nodes[index].getBoundingClientRect()
    if (tile.right > box.right - 1 || tile.left < box.left + 1)
      strip.scrollLeft += tile.left - box.left - (box.width - tile.width) / 2
  }

  function mark(plan, sel) {
    const { slots: seq, locks, layers } = plan
    const slots = timeline(plan)
    const nodes = $('strip').children,
      c = byID(seq[sel]),
      r = slots[sel]
    const { start, end } = moves.group(plan, sel)
    const move = $('moveTo')
    move.disabled = !c || locks[sel]
    move.classList.toggle('linked', end - start > 1)
    move.options[0].textContent =
      'Move ' + pad(start + 1) + (end - start > 1 ? '–' + pad(end) : '') + ' to…'
    move.selectedIndex = 0
    for (let i = 0; i < nodes.length; i++) {
      move.options[i + 1].disabled = !moves.canMove(plan, sel, i)
      nodes[i].classList.toggle('partner', i !== sel && i >= start && i < end)
      nodes[i].classList.toggle('chosen', i === sel)
      const play = nodes[i].querySelector('.setPlay'),
        lock = nodes[i].querySelector('.setLock')
      play.setAttribute('aria-pressed', String(i === sel))
      play.draggable = !!seq[i] && !locks[i]
      if (!seq[i]) play.querySelector('b').textContent = locks[i] ? 'Locked empty' : 'Add a clip'
      nodes[i].classList.toggle('locked', locks[i])
      const group = moves.group(plan, i)
      lock.title =
        (locks[i] ? 'Unlock ' : 'Lock ') +
        'set ' +
        pad(i + 1) +
        (group.end - group.start > 1
          ? ' · Linked ' + pad(group.start + 1) + '–' + pad(group.end)
          : '')
      lock.setAttribute('aria-label', lock.title)
      lock.setAttribute('aria-pressed', String(locks[i]))
    }
    showSet(sel)
    $('layerPanel').hidden = !layers[sel]
    $('layerName').textContent = 'Overlay · ' + (byID(layers[sel])?.title || '')
    const details = $('details')
    details.replaceChildren(
      el('b', 'Set ' + pad(sel + 1) + ' · ' + (c?.title || 'Choose a move') + '  '),
    )
    details.append(
      el(
        'span',
        c
          ? label(c) +
              '  ·  ' +
              stances(c) +
              '  ·  ' +
              (c.seconds / (r.end - r.time)).toFixed(2) +
              '× video'
          : locks[sel]
            ? 'Unlock this set to add a clip'
            : 'Choose a clip to play it here',
      ),
    )
    if (c?.link) details.append(el('span', linkText(c) + ' · Linked', 'linkInfo'))
    const conflicts = Array.from($('strip').querySelectorAll('.bad'), (n) => Number(n.dataset.slot))
    const review = $('fixJoin')
    review.hidden = !conflicts.length
    if (conflicts.length) {
      const i = conflicts.find((i) => i === sel || i === sel + 1) ?? conflicts[0]
      review.textContent =
        (conflicts.length > 1 ? conflicts.length + ' joins to check · ' : '') +
        warning(seq, i) +
        ' Review →'
      review.onclick = () => {
        choose(i)
        $('library').scrollIntoView({ block: 'nearest' })
      }
    }
    const main = moves.span(sel, seq)
    $('remove').textContent =
      main.end - main.start > 1 ? 'Remove ' + (main.end - main.start) : 'Remove'
    $('remove').disabled = !c || locks[sel]
    $('earlier').disabled = start === 0 || locks[sel] || !!locks[start - 1]
    $('later').disabled = end === seq.length || locks[sel] || !!locks[end]
    $('unlayer').disabled = locks[sel]
    $('blend').disabled = locks[sel]
    $('clear').textContent = locks.some(Boolean) ? 'Clear unlocked' : 'Clear'
    $('clear').disabled = $('reset').disabled = locks.every(Boolean)
  }
  return { render, mark }
}
