import { gsap } from 'gsap'
import { controlValue } from './midi.js'

const turn = 2 * Math.PI
const columns = 109
const frameInterval = 1000 / 60

const idleColors = [
  [65, 105, 205], [88, 144, 245], [127, 113, 241], [229, 132, 240],
  [248, 151, 174], [139, 181, 255], [87, 234, 227], [93, 184, 253], [111, 108, 220],
]

const ink = (color, alpha) => `rgba(${color.map(Math.round).join(',')},${alpha})`
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const mix = (from, to, weight) => from + (to - from) * weight

function rgb(hue, saturation, lightness) {
  const chroma = saturation * Math.min(lightness, 1 - lightness)
  return [0, 8, 4].map(offset => {
    const phase = ((offset + hue / 30) % 12 + 12) % 12
    return 255 * (lightness - chroma * clamp(Math.min(phase - 3, 9 - phase), -1, 1))
  })
}

function voiceShape({ note, expression }) {
  const channel = expression?.channel
  const master = channel?.master
  const cc = (number, fallback) => {
    const shared = master ? controlValue(master, number, fallback) : fallback
    return channel ? controlValue(channel, number, shared) : fallback
  }
  const force = (expression?.velocity ?? 0.66) ** 0.68
  const pressure = Math.max(expression?.pressure ?? 0, channel?.pressure ?? 0, master?.pressure ?? 0)
  const bend = (channel?.bend ?? 0) * ((channel?.bendRange ?? (master ? 48 : 2)) + (channel?.bendCents ?? 0))
    + (master ? master.bend * ((master.bendRange ?? 2) + master.bendCents) : 0)
  const pitch = clamp(note + bend, 0, 127)
  const register = pitch / 127
  const fifth = note * 7 % 12
  const timbre = cc(74, 0.5)
  const gain = cc(7, 1) * cc(11, 1) * cc(2, 1)
  const soft = cc(67, 0)
  const damped = expression?.held === false
  const patch = (channel?.program ?? 0) * 0.137 + (channel?.bank ?? 0) * 0.017
  const [hue, spread, texture] = channel?.color ?? [0, 0, 0]
  const pan = (cc(10, 0.5) - 0.5) * 0.46 + (cc(8, 0.5) - 0.5) * 0.18
  const separation = channel ? (((channel.port * 7 + channel.index * 5) % 17) / 16 - 0.5) * 0.17 : 0
  const shift = 51 * (timbre - 0.5) + 15 * Math.tanh(hue) + 22 * Math.sin(patch)
    + 49 * Math.tanh(bend / 5) - 16 * soft + 145 * separation
  const target = clamp((0.12 + 0.88 * force) * Math.sqrt(gain) * (1 - 0.42 * soft)
    * (damped ? 0.65 + 0.20 * Math.max(cc(64, 0), cc(69, 0)) : 1), 0.01, 1)
  // Velocity sets the resting visibility for keys that send no aftertouch.
  const visibility = mix(0.20 + 0.30 * force, 1, pressure ** 0.82)
  return {
    color: rgb(163 + fifth * 30 + shift, 0.84, clamp(0.49 + 0.16 * force - 0.10 * soft, 0.35, 0.72)),
    position: clamp((register - 0.5) * 1.36 + Math.sin(fifth * turn / 12 - 0.4) * 0.25
      + pan + separation + 0.19 * Math.tanh(bend / 4), -0.92, 0.92),
    width: (0.33 - register * 0.17) * (0.72 + 0.54 * force
      + 0.20 * cc(91, 0) + 0.30 * cc(4, 0) + 0.14 * Math.tanh(spread)),
    depth: (1.08 - register * 0.59) * (0.48 + 0.63 * force - 0.24 * soft),
    texture: 0.2 + 0.58 * cc(1, 0) + 0.33 * cc(71, 0) + 0.24 * cc(77, 0)
      + 0.18 * cc(93, 0) + 0.15 * Math.tanh(texture) + 0.14 * Math.sin(patch),
    motion: 1.35 + 3.2 * cc(76, 0),
    target, force, visibility,
    attack: 12 - 7 * cc(73, 0.2),
    decay: (1.05 + 1.45 * (expression?.releaseVelocity ?? 0))
      / (0.65 + cc(72, 0.45) + cc(91, 0) + (expression?.damper ?? 0)),
  }
}

function createRibbon(rows, offset, phase, spread, opacity) {
  return { rows, offset, phase, spread, opacity, points: new Float32Array(rows * columns * 2) }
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

function sampleWaves(samples, voices, bursts, time) {
  for (let col = 0; col < columns; col++) {
    const u = 2 * col / (columns - 1) - 1
    let lift = 0
    let curl = 0
    let waves = 0
    for (const voice of voices) {
      const distance = (u - voice.position) / voice.width
      const weight = voice.level * Math.exp(-distance * distance)
      const angle = distance * (2 + voice.texture) + 0.8
      lift += weight * voice.depth * Math.sin(angle)
      curl += weight * voice.depth * Math.cos(angle)
      waves += weight * (0.52 * voice.strike * Math.cos(distance * 4)
        + voice.texture * Math.sin(distance * 3.4 - time * voice.motion))
    }
    for (const burst of bursts) {
      const distance = (Math.abs(u - burst.position) - burst.travel * 1.12) / (burst.band + 0.12 * burst.travel)
      waves += burst.alpha * burst.force * Math.exp(-distance * distance) * Math.cos(distance * 1.7) * 0.41
    }
    samples[col * 3] = lift
    samples[col * 3 + 1] = curl
    samples[col * 3 + 2] = Math.tanh(waves) * 0.070
  }
}

function paintRibbon(ctx, ribbon, { width, height, time, gradient, beat, samples, opening }, presence) {
  const { rows, offset, phase, spread, points } = ribbon
  const portrait = width < height
  const radius = Math.min(width, height)
  const axisY = portrait ? 0.55 : 0.26
  const crossX = portrait ? 0.24 : 0.095
  const sine = Math.sin(phase)
  const cosine = Math.cos(phase)

  for (let col = 0; col < columns; col++) {
    const u = 2 * col / (columns - 1) - 1
    const lift = Math.tanh(samples[col * 3] * cosine + samples[col * 3 + 1] * sine) * 0.19
    const waves = samples[col * 3 + 2]
    const taper = 0.30 + 0.70 * Math.cos(u * 1.38) ** 2
    const twist = Math.cos(4.65 * u + phase - time * turn / 19 + waves * 4.5 + beat * 0.09)
    // Prime-number periods let the folds drift independently through one another.
    const swell = (Math.sin(6.4 * u + phase + time * turn / 13) * 0.085
      + Math.sin(3.7 * u - phase + time * turn / 23) * 0.12) * (0.73 + opening * 0.27)
    for (let row = 0; row < rows; row++) {
      const v = (2 * row / (rows - 1) - 1) * spread
      const cross = v * taper
      const pleat = Math.sin(8.5 * u + 3.2 * v - time * turn / 11 + phase) * 0.045 * taper
      const index = (row * columns + col) * 2
      points[index] = width * (0.50 + u * 0.68 + cross * crossX * (0.44 + 0.56 * Math.abs(twist)))
      points[index + 1] = height * (0.50 - axisY * u + offset)
        + radius * (swell + lift + waves + cross * (0.31 + 0.035 * beat) * twist + pleat)
    }
  }

  ctx.strokeStyle = gradient
  ctx.fillStyle = gradient
  for (let row = 0; row < rows - 1; row += 4) {
    ctx.beginPath()
    traceRow(ctx, points, row)
    traceRow(ctx, points, Math.min(row + 4, rows - 1), true)
    ctx.closePath()
    ctx.globalAlpha = presence * (0.032 + 0.055 * Math.sin(Math.PI * (row + 2) / (rows + 1)))
    ctx.fill()
  }

  for (let row = 0; row < rows; row++) {
    ctx.beginPath()
    traceRow(ctx, points, row)
    if (row % 6 === 0) {
      ctx.globalAlpha = 0.051 * presence
      ctx.lineWidth = 5.5
      ctx.stroke()
    }
    ctx.globalAlpha = (0.18 + 0.28 * Math.sin(Math.PI * (row + 1) / (rows + 1))) * presence
    ctx.lineWidth = row % 6 === 0 ? 1.06 : 0.68
    ctx.stroke()
  }

  ctx.globalAlpha = 0.098 * presence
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
  const stops = 24
  for (let i = 0; i <= stops; i++) {
    const position = i / stops
    const idle = position * (idleColors.length - 1)
    const left = idleColors[Math.floor(idle)]
    const right = idleColors[Math.ceil(idle)]
    const color = left.map((channel, index) => (channel + (right[index] - channel) * (idle % 1)) * 0.32)
    let total = 0.32
    let exposure = 0
    for (const voice of voices) {
      const distance = (position * 2 - 1 - voice.position * 1.36) / (voice.width * 1.9)
      const falloff = Math.exp(-distance * distance)
      const weight = 1.12 * voice.level * falloff
      total += weight
      exposure += voice.opacity * falloff
      for (let channel = 0; channel < 3; channel++) color[channel] += voice.color[channel] * weight
    }
    gradient.addColorStop(position, ink(color.map(channel => channel / total), 0.61 + 0.39 * (1 - Math.exp(-exposure * 2))))
  }
  return gradient
}

function meshPoint(ribbon, position) {
  const needle = (position + 1) / 2 * (columns - 1)
  const index = (Math.floor(ribbon.rows / 2) * columns + Math.floor(needle)) * 2
  const fraction = needle % 1
  return [
    ribbon.points[index] * (1 - fraction) + ribbon.points[index + 2] * fraction,
    ribbon.points[index + 1] * (1 - fraction) + ribbon.points[index + 3] * fraction,
  ]
}

function paintGlow(ctx, x, y, size, color, opacity, stretch = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.48)
  ctx.scale(1, stretch)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size)
  glow.addColorStop(0, ink(color, opacity))
  glow.addColorStop(0.33, ink(color, opacity * 0.61))
  glow.addColorStop(0.68, ink(color, opacity * 0.14))
  glow.addColorStop(1, ink(color, 0))
  ctx.fillStyle = glow
  ctx.fillRect(-size, -size, size * 2, size * 2)
  ctx.restore()
}

function paintHaze(ctx, ribbon, radius, voices) {
  for (const voice of voices) {
    const [x, y] = meshPoint(ribbon, voice.position)
    paintGlow(ctx, x, y, radius * voice.width * 1.9, voice.color, voice.opacity * 0.17, 0.53)
  }
}

function paintResonance(ctx, ribbon, radius, voices) {
  for (const voice of voices) {
    const [x, y] = meshPoint(ribbon, voice.position)
    const orbit = 7 + 19 * voice.force
    paintGlow(ctx, x, y, radius * voice.width * 0.87, voice.color, voice.opacity * 0.26, 0.74)
    for (let ring = 0; ring < 4; ring++) {
      const size = orbit * (0.80 + ring * 0.47)
      ctx.strokeStyle = ink(voice.color, voice.opacity * (0.55 - 0.115 * ring))
      ctx.lineWidth = 1.07 - ring * 0.14
      ctx.beginPath()
      ctx.ellipse(x, y + ring * 1.45, size, size * (0.46 + ring * 0.025), -0.59 + ring * 0.06, 0, turn)
      ctx.stroke()
    }
    paintGlow(ctx, x, y, 4 + 6 * voice.force, [226, 240, 255], voice.opacity * 0.76)
  }
}

function paintHarmonics(ctx, ribbon, voices, radius, bloom) {
  const pitches = new Map()
  for (const voice of voices) {
    if (!pitches.has(voice.note % 12)) pitches.set(voice.note % 12, voice)
    if (pitches.size >= 8) break
  }
  if (pitches.size < 2) return

  const anchors = [...pitches.values()].sort((a, b) => a.position - b.position)
  for (const [i, left] of anchors.entries()) {
    const [x, y] = meshPoint(ribbon, left.position)
    for (const right of anchors.slice(i + 1)) {
      const [nextX, nextY] = meshPoint(ribbon, right.position)
      const span = Math.hypot(nextX - x, nextY - y)
      if (span < 8) continue
      const interval = Math.abs(right.note - left.note) % 12
      const arch = radius * (0.052 + interval * 0.008 + 0.045 * bloom)
      const strength = Math.min(left.opacity, right.opacity) * Math.min(1, span / 56)
      const edge = ctx.createLinearGradient(x, y, nextX, nextY)
      edge.addColorStop(0, ink(left.color, 0))
      edge.addColorStop(0.37, ink(left.color, (0.28 + 0.23 * bloom) * strength))
      edge.addColorStop(0.65, ink(right.color, (0.25 + 0.20 * bloom) * strength))
      edge.addColorStop(1, ink(right.color, 0))
      ctx.strokeStyle = edge
      for (let arc = 0; arc < 3; arc++) {
        const height = arch * (0.68 + arc * 0.42)
        ctx.lineWidth = arc === 0 ? 2.8 : 0.75
        ctx.globalAlpha = arc === 0 ? 0.44 : 1
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.bezierCurveTo(x + (nextX - x) * 0.24, y - height, nextX - (nextX - x) * 0.24, nextY - height, nextX, nextY)
        ctx.stroke()
      }
    }
  }
  ctx.globalAlpha = 1
}

function sparkImage(color) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const ctx = sprite.getContext('2d')
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  const light = color.map(channel => mix(channel, 255, 0.65))
  glow.addColorStop(0, ink(light, 1))
  glow.addColorStop(0.15, ink(light, 0.79))
  glow.addColorStop(0.34, ink(color, 0.39))
  glow.addColorStop(0.63, ink(color, 0.10))
  glow.addColorStop(1, ink(color, 0))
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 64, 64)
  return sprite
}

function createSparks(force, seed) {
  return Array.from({ length: 14 + Math.round(20 * force) }, (_, index) => ({
    angle: index * 2.399963 + seed,
    spread: 0.26 + (index * 11 % 29) / 35,
    curl: Math.sin(index * 3.17 + seed) * 0.98,
    delay: (index * 7 % 19) * 0.009,
    size: 2.7 + (index * 5 % 13) * 0.28 + force * 1.6,
    glow: 0.47 + (index * 9 % 13) * 0.044,
  }))
}

function paintBursts(ctx, ribbon, bursts, width, height) {
  const radius = Math.min(width, height)
  const trailSamples = bursts.length > 10 ? 3 : 5
  for (const burst of bursts) {
    const opacity = burst.alpha * burst.voice.visibility * (0.35 + burst.force * 0.65)
    if (opacity < 0.004) continue
    if (!burst.origin) {
      const [x, y] = meshPoint(ribbon, burst.position)
      burst.origin = [x / width, y / height]
    }
    const x = burst.origin[0] * width
    const y = burst.origin[1] * height
    const reach = radius * (0.09 + burst.force * 0.22)
    const cloud = reach * (0.22 + burst.travel * 0.78)
    ctx.globalAlpha = 1
    paintGlow(ctx, x + cloud * 0.14, y - cloud * 0.32, cloud, burst.color, opacity * 0.29, 0.78)
    paintGlow(ctx, x - cloud * 0.22, y + cloud * 0.07, cloud * 0.75, burst.color, opacity * 0.14, 0.70)

    for (const spark of burst.sparks) {
      const age = (burst.travel - spark.delay) / (1 - spark.delay)
      for (let tail = trailSamples - 1; tail >= 0; tail--) {
        const t = age - tail * 0.031
        if (t <= 0) continue
        // Initial velocity gives way to drag. The current bends the trail as it rises.
        const distance = reach * spark.spread * (1 - (1 - t) ** 2.35)
        const current = t * t
        const angle = spark.angle + spark.curl * (0.63 * t + 0.57 * current)
        const feather = tail * spark.size * 0.32 * Math.sin(spark.angle * 2 + t * 7)
        const px = x + Math.cos(angle) * distance - Math.sin(angle) * feather + current * reach * 0.19
        const py = y + Math.sin(angle) * distance * 0.83 + Math.cos(angle) * feather - current * reach * 0.48
        const size = spark.size * (1 + 0.21 * tail + 0.25 * current)
        const arrival = Math.min(1, t * 11)
        ctx.globalAlpha = opacity * spark.glow * arrival * (1 - tail * 0.21)
        ctx.drawImage(burst.sprite, px - size, py - size, size * 2, size * 2)
      }
    }
  }
  ctx.globalAlpha = 1
}

export function createNoteVisual(canvas, reducedMotion, readBeat) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null

  const sky = document.createElement('canvas')
  const skyContext = sky.getContext('2d', { alpha: false })
  const ribbons = [
    createRibbon(17, -0.15, 1.85, 1.24, 0.34),
    createRibbon(23, -0.066, -1.05, 1.1, 0.51),
    createRibbon(23, 0.11, 2.4, 0.83, 0.57),
    createRibbon(39, 0, 0, 1, 0.91),
  ]
  const foreground = ribbons.at(-1)
  const samples = new Float32Array(columns * 3)
  const voices = new Map()
  const bursts = new Map()
  const recentAttacks = new Map()
  const field = { bloom: 0, opening: 1 }
  let width = 0
  let height = 0
  let frame = 0
  let lastPaint = 0
  let time = 0.9
  let paused = false
  let lastBloom = -Infinity
  let burstIndex = 0
  const still = () => paused || reducedMotion.matches

  function clearBurst(burst) {
    bursts.get(burst)?.kill()
    bursts.delete(burst)
  }

  function clearEffects() {
    for (const burst of bursts.keys()) clearBurst(burst)
    for (const voice of voices.values()) {
      gsap.killTweensOf(voice)
      voice.strike = 0
    }
    gsap.killTweensOf(field)
    field.opening = 1
    field.bloom = 0
    recentAttacks.clear()
    lastBloom = -Infinity
  }

  function launch(id, note, voice) {
    if (still() || document.hidden) return
    if (bursts.size >= 24) clearBurst(bursts.keys().next().value)
    const seed = note * 0.71 + burstIndex++ * 1.62
    const burst = {
      id, voice, color: voice.color, position: voice.position, force: voice.force,
      sparks: createSparks(voice.force, seed), sprite: sparkImage(voice.color),
      travel: 0, alpha: 0, band: 0.20 + (1 - note / 127) * 0.20,
    }
    const flight = 1.58 + voice.force * 0.88
    const trajectory = gsap.timeline({ onComplete: () => bursts.delete(burst) })
      .to(burst, { travel: 1, duration: flight, ease: 'none' }, 0)
      .to(burst, { alpha: 1, duration: 0.31, ease: 'sine.out' }, 0)
      .to(burst, { alpha: 0, duration: flight - 0.31, ease: 'sine.inOut' }, 0.31)
    bursts.set(burst, trajectory)

    const now = performance.now()
    recentAttacks.set(note % 12, now)
    for (const [pitch, started] of recentAttacks) {
      if (now - started > 115) recentAttacks.delete(pitch)
    }
    if (recentAttacks.size >= 3 && now - lastBloom > 165) {
      lastBloom = now
      gsap.to(field, {
        keyframes: [{ bloom: 0.67, duration: 0.22, ease: 'sine.out' }, { bloom: 0, duration: 1.14, ease: 'sine.inOut' }],
        overwrite: 'auto',
      })
    }
  }

  function draw(beat = 0) {
    if (!width || !height) return
    const active = [...voices.values()].filter(voice => voice.level > 0.006)
    const brightness = 1 - Math.exp(-active.reduce((total, voice) => total + voice.opacity, 0) / 1.65)
    ctx.globalCompositeOperation = 'source-over'
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(sky, 0, 0)
    ctx.restore()
    ctx.globalCompositeOperation = 'screen'
    const gradient = ribbonGradient(ctx, width, active)
    const strongest = active.sort((a, b) => b.level - a.level).slice(0, 48)
    const radius = Math.min(width, height)
    const pulses = [...bursts.keys()]
    sampleWaves(samples, strongest, pulses, time)
    const scene = { width, height, time, gradient, beat, samples, opening: field.opening }
    const presence = 0.85 + 0.34 * brightness + 0.10 * field.bloom
    paintRibbon(ctx, ribbons[0], scene, ribbons[0].opacity * presence)
    paintHaze(ctx, ribbons[0], radius, strongest.slice(0, 12))
    for (const ribbon of ribbons.slice(1)) paintRibbon(ctx, ribbon, scene, ribbon.opacity * presence)
    paintHarmonics(ctx, foreground, strongest, radius, field.bloom)
    paintResonance(ctx, foreground, radius, strongest.slice(0, 20))
    paintBursts(ctx, foreground, pulses, width, height)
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

  function advance(delta, frozen) {
    const blend = frozen ? 1 : 1 - Math.exp(-delta * 8.6)
    for (const [id, voice] of voices) {
      if (voice.sound) {
        const shape = voiceShape(voice.sound)
        for (const property of ['position', 'width', 'depth', 'texture', 'motion', 'visibility', 'force']) {
          shape[property] = mix(voice[property], shape[property], blend)
        }
        shape.color = shape.color.map((color, index) => mix(voice.color[index], color, blend))
        Object.assign(voice, shape)
        voice.level = mix(voice.level, voice.target, frozen ? 1 : 1 - Math.exp(-delta * voice.attack))
      } else {
        voice.level *= Math.exp(-delta * voice.decay)
        if (frozen || voice.level < 0.006) {
          gsap.killTweensOf(voice)
          voices.delete(id)
        }
      }
      voice.opacity = voice.level * voice.visibility
    }
  }

  function tick(now) {
    frame = 0
    if (still()) {
      advance(0, true)
      draw()
      return
    }
    if (now - lastPaint >= frameInterval - 1) {
      const delta = lastPaint ? Math.min((now - lastPaint) / 1000, 0.064) : frameInterval / 1000
      lastPaint = now
      time += delta * 0.77
      advance(delta, false)
      draw(readBeat(now))
    }
    schedule()
  }

  function schedule() {
    if (frame || canvas.hidden || document.hidden) return
    frame = requestAnimationFrame(tick)
  }

  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    lastPaint = 0
  }

  reducedMotion.addEventListener('change', () => {
    stop()
    if (still()) clearEffects()
    schedule()
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop()
      clearEffects()
    }
    else schedule()
  })

  function setVoice(id, sound, immediate = false, restoring = false) {
    if (canvas.hidden) return
    const previous = voices.get(id)
    if (sound) {
      if (previous) gsap.killTweensOf(previous)
      const shape = voiceShape(sound)
      const voice = previous ?? {
        ...shape, note: sound.note, level: still() ? shape.target : shape.target * 0.08, strike: 0,
      }
      voice.sound = sound
      voice.opacity = voice.level * voice.visibility
      voices.set(id, voice)
      if (!still() && !restoring) {
        gsap.to(voice, { keyframes: [
          { strike: 0.16 + 0.54 * shape.force, duration: 0.16, ease: 'sine.out' },
          { strike: 0, duration: 0.76 + shape.force * 0.25, ease: 'sine.inOut' },
        ] })
        launch(id, sound.note, voice)
      }
    } else if (immediate) {
      if (previous) gsap.killTweensOf(previous)
      voices.delete(id)
      for (const burst of bursts.keys()) {
        if (burst.id === id) clearBurst(burst)
      }
    } else if (previous?.sound) {
      previous.decay = voiceShape(previous.sound).decay
      previous.sound = null
    }
    schedule()
  }

  return {
    setVoice,
    invalidate: schedule,
    clearVoices(prefix) {
      for (const [id, voice] of voices) {
        if (id.startsWith(prefix)) {
          gsap.killTweensOf(voice)
          voices.delete(id)
        }
      }
      for (const burst of bursts.keys()) {
        if (burst.id.startsWith(prefix)) clearBurst(burst)
      }
      schedule()
    },
    pause(value) {
      paused = value
      stop()
      if (still()) clearEffects()
      schedule()
    },
    show(active) {
      canvas.hidden = false
      if (!still()) gsap.fromTo(field, { opening: 0 }, { opening: 1, duration: 1.15, ease: 'sine.out' })
      for (const [id, sound] of active) setVoice(id, sound, false, true)
      resize()
      observer.observe(canvas)
      schedule()
    },
    hide() {
      canvas.hidden = true
      observer.disconnect()
      stop()
      clearEffects()
      voices.clear()
      width = height = 0
    },
  }
}
