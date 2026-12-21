import { beadRadius, jetProfile, profileLength, splashPhase, splashSize } from './ocean-jet.js'
import { currentHue } from './ocean-themes.js'

const turn = Math.PI * 2
const ink = (hue, light, alpha) => `hsla(${hue},100%,${light}%,${alpha})`
const shade = (light, base) => light + (base - 50) * (1 - Math.abs(light - 50) / 50)
const noteInk = (drop, light, alpha) => ink(drop.hue, shade(light, drop.lightness), alpha)

function glow(ctx, x, y, radius, hue, intensity, lightness = 50) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, ink(hue, shade(75, lightness), intensity))
  gradient.addColorStop(0.3, ink(hue, shade(52, lightness), intensity * 0.45))
  gradient.addColorStop(1, ink(hue, shade(38, lightness), 0))
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

function currents(ctx, width, height, state) {
  const { time, hue, swell, flow, theme } = state
  ctx.fillStyle = theme.background
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let layer = 0; layer < 7; layer++) {
    const phase = layer * 2.4 + time * 0.16
    const tint = currentHue(theme, hue + layer * 39)
    glow(ctx, width * (0.5 + 0.46 * Math.sin(phase)), height * (0.5 + 0.28 * Math.cos(phase * 1.4)),
      Math.max(width, height) * 0.49, tint, 0.11 + swell * 0.15)
    for (let strand = 0; strand < 14; strand++) {
      ctx.beginPath()
      for (let i = 0; i <= 80; i++) {
        const x = i / 80
        const y = 0.22 + 0.085 * layer + Math.sin(x * 4 + phase + flow) * 0.093
          + Math.cos(phase + x * 9 + strand * 0.07) * 0.043 + Math.sin(x * 17 - phase) * 0.025 + strand * 0.002
        ctx.lineTo(x * width, y * height)
      }
      ctx.strokeStyle = ink(tint, 55, 0.04 + 0.055 * swell)
      ctx.lineWidth = 0.8 + strand * 0.21
      ctx.stroke()
    }
  }
  ctx.restore()
}

function bead(ctx, x, y, r, drop, taper = 0) {
  if (r < 2.2) {
    ctx.fillStyle = noteInk(drop, 90, 0.95)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, turn)
    ctx.fill()
    return
  }
  const glass = ctx.createRadialGradient(x - r * 0.24, y - r * 0.36, 0, x, y, r)
  glass.addColorStop(0, '#fff')
  glass.addColorStop(0.16, noteInk(drop, 86, 1))
  glass.addColorStop(0.49, noteInk(drop, 19, 0.89))
  glass.addColorStop(0.84, noteInk(drop, 56, 0.94))
  glass.addColorStop(1, noteInk(drop, 87, 1))
  ctx.fillStyle = glass
  ctx.beginPath()
  if (taper) {
    for (let i = 0; i <= 40; i++) {
      const a = i * turn / 40
      ctx.lineTo(x + r * Math.cos(a) * (1 - taper * Math.sin(a)), y + r * Math.sin(a))
    }
  } else ctx.arc(x, y, r, 0, turn)
  ctx.fill()
  ctx.strokeStyle = '#ffffffd0'
  ctx.lineWidth = Math.max(0.5, r * 0.09)
  ctx.beginPath()
  ctx.arc(x, y, r * 0.74, 0.53, 1.68)
  ctx.stroke()
}

const profile = new Float32Array(profileLength)

function paintJet(ctx, drop, scale, progress) {
  const { force } = drop
  const jet = jetProfile(progress, force, profile)
  const unit = beadRadius(force, scale)
  if (jet.lift > 0) {
    ctx.save()
    ctx.scale(unit, unit)
    // Bend each band of reflected light around the front of the column.
    // Let the outermost rings fade into the water as they flatten out.
    for (let j = 44; j >= 2; j -= 2) {
      const r = profile[j * 4]
      const light = 0.46 + 0.46 * Math.cos(profile[j * 4 + 3] * 8 + progress * 3)
      const gloss = ctx.createLinearGradient(-r, 0, r, 0)
      gloss.addColorStop(0, noteInk(drop, 16, 0.66))
      gloss.addColorStop(0.09, noteInk(drop, 96, 0.9))
      gloss.addColorStop(0.32, noteInk(drop, 47 + 44 * light, 0.83))
      gloss.addColorStop(0.62, noteInk(drop, 9 + 24 * light, 0.86))
      gloss.addColorStop(0.84, noteInk(drop, 76, 0.64))
      gloss.addColorStop(1, noteInk(drop, 18, 0.75))
      ctx.globalAlpha = Math.min(1, jet.lift * 3) * Math.min(1, ((46 - j) / 15) ** 2)
      ctx.beginPath()
      for (let k = 0; k < j; k++) ctx.lineTo(profile[k * 4], -0.764 * profile[k * 4 + 1])
      ctx.ellipse(0, -0.764 * profile[j * 4 + 1], r, r * 0.645, 0, 0, Math.PI)
      for (let k = j - 1; k >= 0; k--) ctx.lineTo(-profile[k * 4], -0.764 * profile[k * 4 + 1])
      ctx.fillStyle = gloss
      ctx.fill()
    }
    ctx.restore()
  }
  if (jet.bead > 0 && jet.flight < 1) {
    ctx.save()
    ctx.translate(0, -0.764 * unit * jet.center)
    const width = 1 / Math.sqrt(jet.stretch)
    ctx.scale(width, Math.hypot(0.645 * width, 0.764 * jet.stretch))
    bead(ctx, 0, 0, unit * jet.bead * Math.min(1, (1 - jet.flight) * 14), drop, jet.taper)
    ctx.restore()
  }
}

function splash(ctx, drop, scale, detail, fallback) {
  const { force, seed } = drop
  const progress = splashPhase(drop)
  if (progress >= 1) return
  const radius = scale * (0.016 + 0.104 * progress)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = Math.min(1, 5 * (1 - progress))
  if (progress > 0.91) {
    const wave = (progress - 0.91) / 0.09
    const r = beadRadius(force, scale) * (0.52 + 2.3 * wave)
    ctx.beginPath()
    ctx.ellipse(0, 0, r, r * 0.645, 0, 0, turn)
    ctx.strokeStyle = noteInk(drop, 90, Math.sin(wave * Math.PI))
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  // The crown expands and subsides as the central jet rises.
  if (progress < 0.3) {
    ctx.save()
    ctx.globalAlpha *= Math.min(1, (0.3 - progress) * 9)
    const lip = Math.sin(progress / 0.3 * Math.PI) * scale * (0.008 + 0.033 * force)
    const peaks = 6 + Math.round(9 * force)
    const edge = ctx.createLinearGradient(-radius, 0, radius, 0)
    edge.addColorStop(0, noteInk(drop, 97, 0.8))
    edge.addColorStop(0.38, noteInk(drop, 60, 0.15))
    edge.addColorStop(0.75, noteInk(drop, 84, 0.7))
    edge.addColorStop(1, noteInk(drop, 95, 0.45))
    ctx.beginPath()
    for (let i = 0; i <= 108; i++) {
      const a = i / 108 * turn
      const peak = (0.5 + 0.5 * Math.cos(a * peaks + seed + Math.sin(a * 5))) ** 4
      const tip = peak * (0.2 + force) * (0.72 + 0.4 * Math.cos(a * 4 + seed))
      const rim = radius + lip * tip * 0.36
      ctx.lineTo(rim * Math.cos(a), rim * Math.sin(a) * 0.54 - lip * (0.34 + tip))
    }
    ctx.fillStyle = noteInk(drop, 63, 0.2)
    ctx.fill()
    ctx.strokeStyle = edge
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.restore()
  }
  if (fallback) paintJet(ctx, drop, scale, progress)
  const spray = Math.round((7 + 19 * detail) * force ** 1.5)
  for (let i = 0; i < spray; i++) {
    const a = i * 2.4 + seed
    const flight = progress * (1.1 + 0.54 * Math.sin(a * 4) ** 2)
    if (flight >= 1) continue
    const distance = (0.055 + 0.14 * Math.sin(a * 3) ** 2) * scale * flight
    const y = distance * 0.52 * Math.sin(a) - scale * (0.4 + 0.72 * force) * (0.16 + 0.34 * Math.sin(a * 7) ** 2) * flight * (1 - flight)
    bead(ctx, Math.cos(a) * distance, y, 0.65 + scale * 0.0045 * Math.cos(a) ** 2, drop)
  }
}

function ripple(ctx, drop, scale, fallback, detail) {
  const { age, strength, seed, hue, lightness, depth } = drop
  const size = scale * drop.size
  const fade = Math.exp(-age * 1.56)
  const bend = drop.sound?.expression?.channel?.bend ?? 0
  ctx.save()
  ctx.scale(1, 0.645)
  glow(ctx, (bend * 0.06 + 0.08 * depth * Math.cos(seed + age * 0.62)) * size, depth * size * 0.04,
    size * (0.18 + depth * 0.2), hue, Math.min(1, strength * (fallback ? 0.57 : 0.24) + 0.5 * fade), lightness)
  if (age < 1.55) {
    const radius = size * (0.026 + age * 0.32)
    const gradient = ctx.createLinearGradient(-radius, 0, radius, 0)
    for (let k = 0; k <= 6; k++) {
      // Fade the middle of the glint while the jet and bead cross it.
      const visible = k === 3 && !fallback ? Math.min(1, Math.max(0, (splashPhase(drop) - 0.75) * 5)) : 1
      gradient.addColorStop(k / 6, noteInk(drop, k % 2 ? 89 : 55, k % 2 ? visible : 0.35))
    }
    ctx.strokeStyle = gradient
    for (let i = 0; i < 3; i++) {
      const ring = radius - i * size * 0.023
      if (ring <= 0) break
      ctx.beginPath()
      for (let j = 0; j <= 108; j++) {
        const a = j * turn / 108
        const r = ring * (1 + 0.019 * Math.cos(a * 7 + seed + age * 3) + 0.012 * Math.sin(a * 13 - age * 6))
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      ctx.globalAlpha = fade * (0.79 - 0.21 * i)
      ctx.lineWidth = 0.9 + 1.95 * fade
      ctx.stroke()
      ctx.globalAlpha *= 0.15
      ctx.lineWidth = 7
      ctx.stroke()
    }
  }
  ctx.restore()
  if (age < 0.8) splash(ctx, drop, size, detail, fallback)
}

export function paintOcean(ctx, width, height, state, fallback, detail) {
  const scale = splashSize(width, height)
  if (fallback) currents(ctx, width, height, state)
  else ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  // Slow pinpoints of bioluminescence linger at rest.
  for (let i = 0; i < 170; i++) {
    const a = i * 37.32
    const x = (0.5 + Math.sin(a * 2.1) * 0.49 + 0.016 * Math.sin(state.time * 0.24 + a)) * width
    const y = (0.54 + 0.38 * Math.sin(a * 1.7 + 0.08 * Math.cos(a + state.time * 0.45))) * height
    const alpha = (0.16 + 0.39 * state.light) * (0.5 + 0.5 * Math.cos(a + state.time))
    ctx.fillStyle = ink(currentHue(state.theme, state.hue + i * 47), 80, alpha)
    ctx.beginPath()
    ctx.arc(x, y, 0.42 + 1.4 * Math.sin(a) ** 6, 0, turn)
    ctx.fill()
  }
  const spray = Math.min(detail, 18 / Math.max(1, state.drops.length))
  for (const drop of state.drops) {
    if (drop.strength < 0.09 && drop.age > 1.55) continue
    ctx.save()
    ctx.translate(drop.x * width, drop.y * height)
    ripple(ctx, drop, scale, fallback, spray)
    ctx.restore()
  }
  ctx.restore()
}
