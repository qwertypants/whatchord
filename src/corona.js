import init from './corona.wasm?init'
import { controlValue } from './midi.js'

// Blood owns the display list. Canvas coordinates are in viewport heights.
function paint(ctx, data, end, dust) {
  const { width, height } = ctx.canvas
  ctx.setTransform(height, 0, 0, height, width / 2, height / 2)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#030515'
  ctx.fillRect(-width / height, -1, width * 2 / height, 2)
  ctx.globalCompositeOperation = 'lighter'
  ctx.rotate(data[4101])
  ctx.scale(data[4100] + data[4102], data[4100] + data[4102])
  const aspect = width / height
  ctx.drawImage(dust, -aspect / 2, -0.5, aspect, 1)
  ctx.lineJoin = 'round'
  for (let i = 4104; i < end;) {
    const count = data[i++]
    const color = `hsl(${data[i++]} 100% ${data[i++]}%)`
    ctx.globalAlpha = Math.min(1, data[i++])
    const size = data[i++]
    if (count <= 0) {
      const x = data[i++], y = data[i++]
      if (count < 0) {
        ctx.beginPath()
        ctx.arc(x, y, size, 0, Math.PI * 2)
        if (count === -1) {
          ctx.globalCompositeOperation = 'source-over'
          ctx.fillStyle = '#01010a'
          ctx.fill()
          ctx.globalCompositeOperation = 'lighter'
        } else {
          ctx.lineWidth = 0.002
          ctx.strokeStyle = color
          ctx.stroke()
        }
        continue
      }
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size)
      glow.addColorStop(0, color)
      glow.addColorStop(1, 'transparent')
      ctx.fillStyle = glow
      ctx.fillRect(x - size, y - size, size * 2, size * 2)
    } else {
      ctx.beginPath()
      ctx.strokeStyle = color
      ctx.lineWidth = size
      ctx.moveTo(data[i++], data[i++])
      for (let j = 1; j < count; j++) ctx.lineTo(data[i++], data[i++])
      ctx.stroke()
    }
  }
}

export function createCorona(canvas, reducedMotion) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  const voices = new Map()
  const tails = new Map()
  const dust = document.createElement('canvas')
  const surface = dust.getContext('2d', { alpha: false })
  const capacity = 480000
  let wasm, ptr, data, pixels, image
  let quality = 1, frames = 0, elapsed = 0
  let paused = false, frame = 0, last = 0, time = 0, eventTime = -100, signal = 0
  const still = () => paused || reducedMotion.matches
  function schedule() {
    if (wasm && !canvas.hidden && !document.hidden && !frame) frame = requestAnimationFrame(draw)
  }

  init().then(({ exports }) => {
    ptr = exports.blood_alloc(capacity * 8, 8)
    pixels = exports.blood_alloc(1048576 * 4, 8)
    data = new Float64Array(exports.memory.buffer, ptr, capacity)
    wasm = exports
    resize()
  })

  function draw(now) {
    frame = 0
    if (!image) return
    const dt = last && !still() ? Math.max(0, Math.min(0.1, (now - last) / 1000)) : 0
    time += dt
    if (dt) {
      elapsed += dt
      if (++frames === 18) {
        if (elapsed > 0.455) quality = Math.max(0, quality - 0.25)
        if (elapsed < 0.325) quality = Math.min(1, quality + 0.25)
        frames = elapsed = 0
      }
    }
    last = now
    let count = 0, pedal = 0
    function write({ note, expression: e, start, release }) {
      const channel = e?.channel
      const master = channel?.master
      if (channel) pedal = Math.max(pedal, controlValue(channel, 64), master ? controlValue(master, 64) : 0)
      const i = count++ * 8
      data[i] = note
      data[i+1] = e?.velocity ?? 0.7
      data[i+2] = start
      data[i+3] = release
      data[i+4] = (channel?.bend ?? 0) + (master?.bend ?? 0)
      data[i+5] = Math.max(e?.pressure ?? 0, channel?.pressure ?? 0, master?.pressure ?? 0)
      data[i+6] = channel ? controlValue(channel, 1) + controlValue(channel, 74) : 0
      data[i+7] = channel?.index ?? 0
    }
    for (const voice of voices.values()) {
      if (count === 512) break
      write(voice)
    }
    for (const [id, voice] of tails) {
      if (count === 512 || still()) tails.delete(id)
      else write(voice)
    }
    const end = wasm.render(ptr, data.length, count, time, canvas.width / canvas.height, time - eventTime, signal, quality, dt, pedal)
    wasm.dust(pixels, image.width * image.height, image.width, image.height, time,
      data[4096], data[4097], data[4098], quality, data[4103])
    surface.putImageData(image, 0, 0)
    let index = voices.size
    for (const id of tails.keys()) if (data[index++ * 8 + 3] >= 1) tails.delete(id)
    paint(ctx, data, end, dust)
    if (!still()) schedule()
  }

  function resize() {
    if (canvas.hidden) return
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(8294400 / (w*h)))
    canvas.width = Math.round(w*ratio)
    canvas.height = Math.round(h*ratio)
    const factor = Math.min(ratio, Math.sqrt(1048576 / (w*h)))
    dust.width = Math.max(1, Math.floor(w*factor))
    dust.height = Math.max(1, Math.floor(h*factor))
    if (wasm) {
      const rgba = new Uint8ClampedArray(wasm.memory.buffer, pixels, dust.width * dust.height * 4)
      rgba.fill(0)
      image = new ImageData(rgba, dust.width, dust.height)
    }
    schedule()
  }

  function reset() {
    cancelAnimationFrame(frame)
    frame = last = 0
    if (still() || document.hidden) tails.clear()
    schedule()
  }

  function setVoice(id, sound, immediate) {
    if (canvas.hidden) return
    const voice = voices.get(id)
    if (sound) {
      tails.delete(id)
      voices.set(id, { ...sound, start: time, release: -1 })
    } else {
      voices.delete(id)
      if (voice && !immediate && !still()) tails.set(id, { ...voice, release: time })
    }
    schedule()
  }

  const observer = new ResizeObserver(resize)
  document.addEventListener('visibilitychange', reset)
  reducedMotion.addEventListener('change', reset)
  return {
    show(active) {
      canvas.hidden = false
      for (const [id, voice] of active) setVoice(id, voice)
      observer.observe(canvas)
      resize()
    },
    hide() {
      canvas.hidden = true
      observer.disconnect()
      voices.clear()
      tails.clear()
      time = 0
      eventTime = -100
      reset()
      canvas.width = canvas.height = 1
    },
    setVoice,
    clearVoices(prefix) {
      for (const map of [voices, tails]) for (const id of map.keys()) if (id.startsWith(prefix)) map.delete(id)
      schedule()
    },
    midi(bytes) {
      if (canvas.hidden || still()) return
      eventTime = time
      signal = bytes[0] + (bytes[1] ?? 0) + (bytes[2] ?? 0)
      schedule()
    },
    invalidate: schedule,
    pause(value) {
      paused = value
      reset()
    },
  }
}
