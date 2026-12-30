// The demo is a top-down floor map. Each marker follows one partner.
const examples = [
  ['Side sway', 'open', 'open'],
  ['Come together', 'open', 'closed'],
  ['Circle in hold', 'closed', 'closed'],
  ['Open out', 'closed', 'open'],
  ['Rock away', 'open', 'open'],
  ['Orbit', 'open', 'open'],
  ['Passing arc', 'open', 'open'],
  ['Mirror steps', 'open', 'open'],
]

export function demoClips() {
  const link = { kind: 'Turn', ids: ['03', '04'] }
  return examples.map(([title, startStance, endStance], index) => {
    const id = String(index + 1).padStart(2, '0')
    return {
      id,
      title,
      startStance,
      endStance,
      source: 'demo',
      seconds: 5,
      link: link.ids.includes(id) ? link : null,
      video: './demo/' + id + '.mp4',
      thumb: './demo/' + id + '.jpg',
      beats: Array.from({ length: 9 }, (_, i) => (i * 5) / 8),
    }
  })
}

function ready(media, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 15000)
    function finish(ok) {
      clearTimeout(timer)
      media['on' + event] = media.onerror = null
      if (ok && Number.isFinite(media.duration) && media.duration > 0) resolve()
      else reject(Error('Could not read this media file. Choose a format your browser can play.'))
    }
    media['on' + event] = () => finish(true)
    media.onerror = () => finish(false)
  })
}

// File references survive re-selection in another tab without exposing an
// absolute path. Only the user can supply the bytes through the file input.
export const fileId = (file) => 'local:' + file.size + ':' + file.name

export async function localMedia(file, type) {
  const media = document.createElement(type)
  media.muted = true
  media.playsInline = true
  media.preload = type === 'audio' ? 'metadata' : 'auto'
  const url = URL.createObjectURL(file)
  try {
    const loading = ready(media, type === 'audio' ? 'loadedmetadata' : 'loadeddata')
    media.src = url
    await loading
    const id = fileId(file)
    if (type === 'audio') return { id, title: file.name, url, duration: media.duration }
    const seconds = media.duration
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = 225
    const scale = Math.min(canvas.width / media.videoWidth, canvas.height / media.videoHeight)
    const w = media.videoWidth * scale,
      h = media.videoHeight * scale
    const context = canvas.getContext('2d')
    context.fillStyle = '#0b2927'
    context.fillRect(0, 0, 400, 225)
    context.drawImage(media, (400 - w) / 2, (225 - h) / 2, w, h)
    return {
      id,
      title: file.name.replace(/\.[^.]+$/, ''),
      source: 'local',
      seconds,
      video: url,
      thumb: canvas.toDataURL('image/jpeg', 0.85),
      beats: Array.from({ length: 9 }, (_, i) => (i * seconds) / 8),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  } finally {
    media.removeAttribute('src')
    media.load()
  }
}

// A short decaying click on each count. A PCM metronome lets demo playback,
// seeking, speed changes and real soundtracks all use the same audio clock.
export function metronome(bpm, sets) {
  const rate = 12000
  const samplesPerCount = (rate * 60) / bpm
  const length = Math.ceil(sets * 8 * samplesPerCount)
  const bytes = new Uint8Array(44 + length)
  const header = new DataView(bytes.buffer)
  const tag = (i, text) => bytes.set(new TextEncoder().encode(text), i)
  const u32 = (i, n) => header.setUint32(i, n, true)
  const u16 = (i, n) => header.setUint16(i, n, true)
  tag(0, 'RIFF')
  u32(4, 36 + length)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 1)
  u32(24, rate)
  u32(28, rate)
  u16(32, 1)
  u16(34, 8)
  tag(36, 'data')
  u32(40, length)
  bytes.fill(128, 44)
  for (let count = 0; count < sets * 8; count++) {
    const start = 44 + Math.round(count * samplesPerCount)
    const amplitude = count % 8 === 0 ? 64 : 34
    for (let i = 0; i < 360; i++) {
      bytes[start + i] = 128 + Math.round(amplitude * Math.exp(-i / 56) * Math.sin(i * 0.65))
    }
  }
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
}
