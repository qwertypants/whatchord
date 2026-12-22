// The typing octave takes up the middle of the sheet. The complete MIDI range
// still has a fixed, ordered place on either side of it.
function pitchPosition(note) {
  if (note < 60) return 0.06 + 0.24 * note / 60
  if (note <= 72) return 0.30 + 0.44 * (note - 60) / 12
  return 0.74 + 0.20 * (note - 72) / 55
}

// Chromatic order from C to B. Octaves share their color.
const pitchColors = [
  '#ffb340', '#ff7954', '#ff5688', '#ef64d5', '#62edb0', '#36ccce',
  '#52d9ff', '#9674ff', '#6b9bff', '#badb56', '#ffdd64', '#459bff',
]

const traceDuration = 1.65
const rows = 22
// Sample each pitch exactly, with extra slices between neighboring creases.
const positions = [0]
const pitchColumns = []
for (let note = 0; note <= 127; note++) {
  const left = positions.at(-1)
  const right = pitchPosition(note)
  const steps = Math.ceil((right - left) * 220)
  for (let i = 1; i <= steps; i++) positions.push(left + (right - left) * i / steps)
  pitchColumns.push(positions.length - 1)
}
positions.push(1)
const columns = positions.length - 1
const arch = Array.from({ length: rows + 1 }, (_, j) => 0.68 + 0.32 * Math.sin(Math.PI * j / rows))

export function createAfterimage(canvas, reducedMotion) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  const voices = new Map()
  const traces = new Map()
  const ridges = new Float32Array(columns + 1)
  const ridgePitch = new Uint8Array(columns + 1)
  const shimmer = new Float32Array(columns + 1)
  const xs = new Float32Array((columns + 1) * (rows + 1))
  const ys = new Float32Array(xs.length)
  const restingY = new Float32Array(xs.length)
  let visible = false
  let paused = false
  let frame = 0
  let last = 0
  let time = 0
  let width = 0
  let height = 0
  let background
  const still = () => paused || reducedMotion.matches

  function schedule() {
    if (visible && !document.hidden && !frame) frame = requestAnimationFrame(draw)
  }

  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2800000 / (width * height)))
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    background = ctx.createRadialGradient(width * 0.56, height * 0.52, 0,
      width * 0.52, height * 0.54, Math.max(width * 0.68, height * 0.75))
    background.addColorStop(0, '#34273d')
    background.addColorStop(0.48, '#181728')
    background.addColorStop(1, '#090b14')
    for (let i = 0; i <= columns; i++) {
      for (let j = 0; j <= rows; j++) {
        const k = i * (rows + 1) + j
        const [x, y] = project(positions[i], j, 0)
        xs[k] = x
        restingY[k] = y
      }
    }
    schedule()
  }

  function attack(id, sound, settled) {
    const { note, expression } = sound
    traces.delete(note)
    voices.set(id, { note, force: expression?.velocity ?? 0.7, age: settled ? 2 : 0 })
  }

  function setVoice(id, sound, immediate) {
    if (!visible) return
    if (sound) attack(id, sound, still())
    else {
      const voice = voices.get(id)
      if (!voice) return
      voices.delete(id)
      if (!immediate && !still() && !Array.from(voices.values()).some(other => other.note === voice.note)) {
        traces.set(voice.note, { ...voice, id, released: 0 })
      }
    }
    schedule()
  }

  function foldHeight(voice) {
    return (0.12 + voice.force * 0.14) * (1 - 0.8 * Math.exp(-voice.age * 16))
  }

  // Project one continuous sheet. Each crease follows the same line through
  // its depth, so changing a neighboring pitch never moves the held crease.
  function project(u, row, lift) {
    const v = row / rows
    const wave = Math.sin(u * 8.4 + v * 1.9 - 1.3)
    const x = -0.065 + 1.13 * u + (v - 0.5) * (0.09 * Math.cos(u * 4.2) + 0.025)
    const y = 0.55 + 0.095 * wave + (v - 0.5) * (0.23 + 0.12 * Math.sin(u * 5.7 + 0.3))
      + 0.024 * Math.sin(u * 14 - v * 2.7) - lift * arch[row]
    return [x * width, y * height]
  }

  function lineAt(note, lift) {
    const column = pitchColumns[note]
    ctx.beginPath()
    for (let j = 0; j <= rows; j++) {
      const k = column * (rows + 1) + j
      const x = xs[k]
      const y = ys[k] + (ridges[column] - lift) * height * arch[j]
      if (j === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  function draw(now) {
    frame = 0
    if (!visible || document.hidden || !width || !height) return
    const frozen = still()
    // A quiet sheet needs fewer paints. New notes interrupt the idle pace.
    if (!frozen && !voices.size && !traces.size && last && now - last < 1000 / 32) {
      schedule()
      return
    }
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0
    last = now
    if (!frozen) time += dt
    const held = new Map()
    for (const voice of voices.values()) {
      voice.age = frozen ? 2 : voice.age + dt
      const previous = held.get(voice.note)
      if (!previous || foldHeight(voice) > foldHeight(previous)) held.set(voice.note, voice)
    }

    ridges.fill(0)
    for (const voice of held.values()) {
      const center = pitchPosition(voice.note)
      const spread = 0.056 - 0.044 * voice.note / 127
      const lift = foldHeight(voice)
      for (let i = 0; i <= columns; i++) {
        const distance = (positions[i] - center) / spread
        const influence = Math.max(0, 1 - Math.abs(distance))
        const rise = lift * influence * influence
        if (rise > ridges[i]) {
          ridges[i] = rise
          ridgePitch[i] = voice.note % 12
        }
      }
    }

    shimmer.fill(0)
    function addPulse(voice, age) {
      if (frozen || age >= 1.4) return
      const center = pitchPosition(voice.note)
      const strength = (1 - age / 1.4) * voice.force
      for (let i = 0; i <= columns; i++) {
        const distance = Math.abs(positions[i] - center)
        const front = (distance - age * 0.37) / 0.055
        shimmer[i] += strength * Math.exp(-front * front)
      }
    }
    for (const voice of held.values()) addPulse(voice, voice.age)
    for (const trace of traces.values()) addPulse(trace, trace.age + trace.released)
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i <= columns; i++) {
      const u = positions[i]
      // The two edges roll out of phase, twisting each passing swell through the silk.
      const back = 0.049 * Math.sin(7.8 * u - time * 1.05)
      const front = 0.068 * Math.sin(7.8 * u - time * 1.05 - 1.3)
      const undertow = 0.024 * Math.sin(3.8 * u - time * 0.47)
      for (let j = 0; j <= rows; j++) {
        const k = i * (rows + 1) + j
        const current = back + (front - back) * j / rows + undertow * arch[j]
        ys[k] = restingY[k] + height * (current - ridges[i] * arch[j])
      }
    }

    // Lay down a seamless base, then shade each strip by its slope to the light.
    ctx.beginPath()
    ctx.moveTo(xs[0], ys[0])
    for (let i = 1; i <= columns; i++) ctx.lineTo(xs[i * (rows + 1)], ys[i * (rows + 1)])
    for (let i = columns; i >= 0; i--) ctx.lineTo(xs[i * (rows + 1) + rows], ys[i * (rows + 1) + rows])
    const drift = 0.065 * Math.sin(time * 0.44)
    const silk = ctx.createLinearGradient(0, height * 0.34, width, height * 0.62)
    silk.addColorStop(0, '#184b88')
    silk.addColorStop(0.19 + drift, '#15c5bb')
    silk.addColorStop(0.38 + drift, '#4666d9')
    silk.addColorStop(0.55 + drift, '#9851d0')
    silk.addColorStop(0.72 + drift, '#e95898')
    silk.addColorStop(0.87 + drift, '#ff9764')
    silk.addColorStop(1, '#b74c80')
    ctx.fillStyle = silk
    ctx.fill()
    const phase = 0.24 * Math.sin(time * 0.65)
    for (let i = 0; i < columns; i++) {
      const a = i * (rows + 1)
      const b = a + rows + 1
      const slope = (ys[b + rows / 2] - ys[a + rows / 2]) / (height * (positions[i + 1] - positions[i]))
      const glint = Math.cos(positions[i] * 11 - time * 1.48)
      const light = Math.tanh(-slope * 0.9 + phase + 0.45 * glint + 1.4 * shimmer[i])
      ctx.beginPath()
      ctx.moveTo(xs[a], ys[a])
      for (let j = 0; j <= rows; j++) ctx.lineTo(xs[b + j], ys[b + j])
      for (let j = rows; j >= 0; j--) ctx.lineTo(xs[a + j], ys[a + j])
      if (ridges[i] > 0) {
        ctx.fillStyle = pitchColors[ridgePitch[i]]
        ctx.globalAlpha = Math.min(0.95, ridges[i] * 6)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      ctx.fillStyle = light > 0 ? 'rgba(244,251,255,' + (light * 0.40) + ')' : 'rgba(16,12,49,' + (-light * 0.76) + ')'
      ctx.fill()
    }

    for (let j = 0; j <= rows; j++) {
      ctx.beginPath()
      ctx.moveTo(xs[j], ys[j])
      for (let k = rows + 1 + j; k < xs.length; k += rows + 1) ctx.lineTo(xs[k], ys[k])
      ctx.lineWidth = j === rows ? 1.3 : 0.7
      // Carry a highlight along the threads, with the front edge a little behind.
      const travel = (time * 0.115 + 0.19 - 0.14 * j / rows + 1) % 1
      const center = (travel * 1.8 - 0.4) * width
      const thread = ctx.createLinearGradient(center - 0.28 * width, 0, center + 0.28 * width, 0)
      const baseline = j === 0 || j === rows ? '#efd5bfaa' : '#fff2da32'
      thread.addColorStop(0, baseline)
      thread.addColorStop(0.58, '#fff4dece')
      thread.addColorStop(1, baseline)
      ctx.strokeStyle = thread
      ctx.stroke()
    }

    ctx.shadowBlur = 7
    for (const voice of held.values()) {
      ctx.shadowColor = pitchColors[voice.note % 12]
      ctx.strokeStyle = ctx.shadowColor
      ctx.lineWidth = 1.6
      lineAt(voice.note, foldHeight(voice))
    }
    for (const [note, trace] of traces) {
      trace.released += dt
      const remaining = 1 - trace.released / traceDuration
      if (frozen || remaining <= 0) {
        traces.delete(note)
        continue
      }
      ctx.shadowColor = pitchColors[note % 12]
      ctx.strokeStyle = ctx.shadowColor
      ctx.globalAlpha = remaining
      ctx.lineWidth = 1.7
      lineAt(note, foldHeight(trace))
    }
    ctx.globalAlpha = 1
    ctx.shadowBlur = 0
    if (!frozen) schedule()
    else last = 0
  }

  function resetMotion() {
    cancelAnimationFrame(frame)
    frame = last = 0
    if (document.hidden || still()) traces.clear()
    schedule()
  }

  const observer = new ResizeObserver(resize)
  document.addEventListener('visibilitychange', resetMotion)
  reducedMotion.addEventListener('change', resetMotion)
  return {
    show(active) {
      visible = true
      canvas.hidden = false
      for (const [id, voice] of active) attack(id, voice, true)
      resize()
      observer.observe(canvas)
    },
    hide() {
      visible = false
      resetMotion()
      observer.disconnect()
      voices.clear()
      traces.clear()
      canvas.hidden = true
      canvas.width = canvas.height = 1
      time = 0
    },
    setVoice,
    clearVoices(prefix) {
      for (const id of voices.keys()) if (id.startsWith(prefix)) voices.delete(id)
      for (const [note, trace] of traces) if (trace.id.startsWith(prefix)) traces.delete(note)
      schedule()
    },
    invalidate: schedule,
    pause(value) {
      paused = value
      resetMotion()
    },
  }
}
