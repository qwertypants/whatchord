const turn = 2 * Math.PI
const columns = 109
const frameInterval = 1000 / 30

// A fifth advances one step around the palette. Octaves keep the same hue.
const fifthColors = [
  [95, 246, 216], [110, 217, 255], [110, 158, 255], [166, 144, 255],
  [223, 152, 255], [255, 151, 220], [255, 151, 169], [255, 184, 130],
  [255, 219, 144], [215, 237, 161], [170, 241, 175], [117, 242, 192],
]
const idleColors = [
  [65, 105, 205], [88, 144, 245], [127, 113, 241], [229, 132, 240],
  [248, 151, 174], [139, 181, 255], [87, 234, 227], [93, 184, 253], [111, 108, 220],
]

const ink = (color, alpha) => `rgba(${color.map(Math.round).join(',')},${alpha})`

function createRibbon(rows, offset, phase, spread) {
  return { rows, offset, phase, spread, points: new Float32Array(rows * columns * 2) }
}

function paintSky(ctx, width, height) {
  ctx.fillStyle = '#070916'
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  ctx.scale(width, height)
  for (const [x, y, radius, color] of [
    [0.27, 0.23, 0.54, 'rgba(40,57,112,.37)'],
    [0.65, 0.58, 0.45, 'rgba(93,45,96,.25)'],
    [0.88, 0.73, 0.43, 'rgba(21,75,99,.30)'],
  ]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
    glow.addColorStop(0, color)
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1, 1)
  }
  ctx.restore()

  // The golden angle keeps the points evenly scattered without a visible grid.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < 379; i++) {
    const angle = i * goldenAngle
    const radius = Math.sqrt(i / 379)
    const x = width * (0.5 + 0.72 * radius * Math.cos(angle))
    const y = height * (0.5 + 0.72 * radius * Math.sin(angle))
    const size = i % 17 === 0 ? 1.7 : 0.8
    ctx.fillStyle = i % 17 === 0 ? '#a9c5f467' : '#a9c5f42d'
    ctx.fillRect(x, y, size, size)
  }

  const portrait = width < height
  const orbit = Math.min(width, height)
  ctx.strokeStyle = '#839bd626'
  ctx.lineWidth = 0.75
  for (const radius of [0.50, 0.55, 0.62]) {
    ctx.beginPath()
    ctx.ellipse(width * 0.5, height * 0.49, orbit * radius, orbit * radius * 0.63,
      portrait ? -1.02 : -0.39, radius * 5, turn + radius * 2.8)
    ctx.stroke()
  }
}

function traceRow(ctx, points, row, reverse = false) {
  const start = row * columns * 2
  for (let col = 0; col < columns; col++) {
    const index = start + (reverse ? columns - 1 - col : col) * 2
    if (!col && !reverse) ctx.moveTo(points[index], points[index + 1])
    else ctx.lineTo(points[index], points[index + 1])
  }
}

function paintRibbon(ctx, ribbon, width, height, time, voices, gradient, presence) {
  const { rows, offset, phase, spread, points } = ribbon
  const portrait = width < height
  const radius = Math.min(width, height)
  const axisY = portrait ? 0.55 : 0.26
  const crossX = portrait ? 0.24 : 0.095

  for (let col = 0; col < columns; col++) {
    const u = 2 * col / (columns - 1) - 1
    let lift = 0
    for (const voice of voices) {
      const distance = (u - voice.position) / voice.width
      lift += voice.level * voice.depth * Math.exp(-distance * distance) * Math.cos(distance * 2)
    }
    lift = Math.tanh(lift) * 0.17
    const taper = 0.30 + 0.70 * Math.cos(u * 1.38) ** 2
    const twist = Math.cos(4.8 * u + phase - time * turn / 19)
    // Prime-number periods let the folds drift independently through one another.
    const swell = Math.sin(6.4 * u + phase + time * turn / 13) * 0.085
      + Math.sin(3.7 * u - phase + time * turn / 23) * 0.12
    for (let row = 0; row < rows; row++) {
      const v = (2 * row / (rows - 1) - 1) * spread
      const cross = v * taper
      const pleat = Math.sin(8.5 * u + 3.2 * v - time * turn / 11 + phase) * 0.045 * taper
      const index = (row * columns + col) * 2
      points[index] = width * (0.50 + u * 0.68 + cross * crossX * (0.44 + 0.56 * Math.abs(twist)))
      points[index + 1] = height * (0.50 - axisY * u + offset)
        + radius * (swell + lift + cross * 0.34 * twist + pleat)
    }
  }

  ctx.strokeStyle = gradient
  ctx.fillStyle = gradient
  for (let row = 0; row < rows - 1; row += 4) {
    ctx.beginPath()
    traceRow(ctx, points, row)
    traceRow(ctx, points, Math.min(row + 4, rows - 1), true)
    ctx.closePath()
    ctx.globalAlpha = presence * (row % 8 === 0 ? 0.078 : 0.037)
    ctx.fill()
  }

  for (let row = 0; row < rows; row++) {
    ctx.beginPath()
    traceRow(ctx, points, row)
    if (row % 6 === 0) {
      ctx.globalAlpha = 0.064 * presence
      ctx.lineWidth = 5
      ctx.stroke()
    }
    ctx.globalAlpha = (row % 6 === 0 ? 0.62 : 0.33) * presence
    ctx.lineWidth = row % 6 === 0 ? 1.1 : 0.66
    ctx.stroke()
  }

  ctx.globalAlpha = 0.13 * presence
  ctx.lineWidth = 0.6
  ctx.beginPath()
  for (let col = 2; col < columns; col += 3) {
    for (let row = 0; row < rows; row++) {
      const index = (row * columns + col) * 2
      if (row) ctx.lineTo(points[index], points[index + 1])
      else ctx.moveTo(points[index], points[index + 1])
    }
  }
  ctx.stroke()
  ctx.globalAlpha = 1
}

function ribbonGradient(ctx, width, voices) {
  const gradient = ctx.createLinearGradient(0, 0, width, 0)
  for (let i = 0; i < idleColors.length; i++) {
    const position = i / (idleColors.length - 1)
    const color = idleColors[i].map(channel => channel * 0.58)
    let total = 0.58
    for (const voice of voices) {
      const distance = (position * 2 - 1 - voice.position * 1.35) * 2.8
      const weight = voice.level * Math.exp(-distance * distance)
      total += weight
      for (let channel = 0; channel < 3; channel++) color[channel] += voice.color[channel] * weight
    }
    gradient.addColorStop(position, ink(color.map(channel => channel / total), 1))
  }
  return gradient
}

function paintResonance(ctx, ribbon, radius, voices) {
  for (const voice of voices) {
    const col = Math.round((voice.position + 1) / 2 * (columns - 1))
    const index = (Math.floor(ribbon.rows / 2) * columns + col) * 2
    const [x, y] = ribbon.points.subarray(index, index + 2)
    const size = radius * voice.width * (0.61 + 0.24 * voice.strike)
    const halo = ctx.createRadialGradient(x, y, 0, x, y, size)
    halo.addColorStop(0, ink(voice.color, 0.25 * voice.level))
    halo.addColorStop(0.25, ink(voice.color, 0.14 * voice.level))
    halo.addColorStop(1, ink(voice.color, 0))
    ctx.fillStyle = halo
    ctx.fillRect(x - size, y - size, size * 2, size * 2)

    ctx.strokeStyle = ink(voice.color, 0.56 * voice.level)
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.ellipse(x, y, 8 + 8 * voice.strike, 4 + 4 * voice.strike, -0.6, 0, turn)
    ctx.stroke()
    ctx.fillStyle = ink([238, 248, 255], 0.85 * voice.level)
    ctx.beginPath()
    ctx.arc(x, y, 1.6 + 0.8 * voice.strike, 0, turn)
    ctx.fill()
  }
}

export function createNoteVisual(canvas, reducedMotion) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null

  const sky = document.createElement('canvas')
  const skyContext = sky.getContext('2d', { alpha: false })
  const ribbons = [createRibbon(23, 0.13, 2.4, 0.76), createRibbon(37, 0, 0, 1)]
  const voices = new Map()
  let width = 0
  let height = 0
  let frame = 0
  let lastPaint = 0
  let time = 0.9

  function draw() {
    if (!width || !height) return
    const active = [...voices.values()]
    const brightness = Math.min(1, active.reduce((total, voice) => total + voice.level, 0) / 4)
    ctx.globalCompositeOperation = 'source-over'
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(sky, 0, 0)
    ctx.restore()
    ctx.globalCompositeOperation = 'screen'
    const gradient = ribbonGradient(ctx, width, active)
    paintRibbon(ctx, ribbons[0], width, height, time, active, gradient, 0.52 + 0.17 * brightness)
    paintRibbon(ctx, ribbons[1], width, height, time, active, gradient, 0.94 + 0.24 * brightness)
    const brightest = active.sort((a, b) => b.level - a.level).slice(0, 16)
    paintResonance(ctx, ribbons[1], Math.min(width, height), brightest)
  }

  function resize() {
    if (canvas.hidden) return
    const bounds = canvas.getBoundingClientRect()
    width = bounds.width
    height = bounds.height
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75, 2300 / Math.max(width, height, 1))
    sky.width = canvas.width = Math.max(1, Math.round(width * ratio))
    sky.height = canvas.height = Math.max(1, Math.round(height * ratio))
    const scaleX = canvas.width / Math.max(1, width)
    const scaleY = canvas.height / Math.max(1, height)
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
    skyContext.setTransform(scaleX, 0, 0, scaleY, 0, 0)
    paintSky(skyContext, width, height)
    draw()
  }

  const observer = new ResizeObserver(resize)

  function tick(now) {
    frame = 0
    if (now - lastPaint >= frameInterval - 1) {
      const delta = Math.min((now - lastPaint) / 1000, 0.08)
      lastPaint = now
      time += delta
      for (const [note, voice] of voices) {
        if (voice.held) voice.level += (1 - voice.level) * (1 - Math.exp(-delta * 10))
        else voice.level *= Math.exp(-delta * 1.65)
        voice.strike *= Math.exp(-delta * 2.6)
        if (!voice.held && voice.level < 0.012) voices.delete(note)
      }
      draw()
    }
    schedule()
  }

  function schedule() {
    if (frame || canvas.hidden || document.hidden || reducedMotion.matches) return
    frame = requestAnimationFrame(tick)
  }

  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    lastPaint = 0
  }

  reducedMotion.addEventListener('change', () => {
    stop()
    if (canvas.hidden) return
    if (reducedMotion.matches) {
      for (const [note, voice] of voices) {
        if (voice.held) Object.assign(voice, { level: 1, strike: 0 })
        else voices.delete(note)
      }
      draw()
    } else schedule()
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
    else schedule()
  })

  function setNotes(active) {
    const played = new Set(active)
    for (const [note, voice] of voices) {
      const held = played.has(note)
      if (held && !voice.held) {
        voice.level = Math.max(0.54, voice.level)
        voice.strike = 1
      }
      voice.held = held
      if (!voice.held && reducedMotion.matches) voices.delete(note)
    }

    for (const note of played) {
      if (voices.has(note)) continue
      const fifth = note * 7 % 12
      const register = note / 127
      voices.set(note, {
        color: fifthColors[fifth],
        position: (register - 0.5) * 0.94 + Math.sin(fifth * turn / 12 - 0.4) * 0.37,
        width: 0.30 - register * 0.17,
        depth: (0.92 - register * 0.63) * Math.cos(fifth * turn / 12 + 0.5),
        level: reducedMotion.matches ? 1 : 0.54,
        strike: reducedMotion.matches ? 0 : 1,
        held: true,
      })
    }
    if (reducedMotion.matches) draw()
  }

  return {
    setNotes,
    show(active) {
      canvas.hidden = false
      setNotes(active)
      resize()
      observer.observe(canvas)
      schedule()
    },
    hide() {
      canvas.hidden = true
      observer.disconnect()
      stop()
      voices.clear()
      width = height = 0
    },
  }
}
