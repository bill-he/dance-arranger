export const $ = (id) => document.getElementById(id)
export function el(tag, text, style) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (style) node.className = style
  return node
}
export const pad = (x) => String(x).padStart(2, '0')
export const stamp = (t) => Math.floor(t / 60) + ':' + pad(Math.floor(t % 60))
export const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const stances = (c) =>
  c.startStance
    ? titleCase(c.startStance) + ' → ' + titleCase(c.endStance)
    : c.seconds.toFixed(1) + 's · My video'
export const label = (c) => (c.source === 'demo' ? c.id : 'Video')
export const linkText = (c) => (c.link ? c.link.kind + ' · ' + c.link.ids.join(' + ') : '')
export const partNumber = (c) => c.link.ids.indexOf(c.id) + 1 + '/' + c.link.ids.length

let timer
export function tell(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3800)
}
