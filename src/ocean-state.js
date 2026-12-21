import { identifyChord } from './chords.js'
import { oceanThemes } from './ocean-themes.js'

const mix = (a, b, t) => a + (b - a) * t
const approach = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt))
const noteHues = [210, 30, 270, 60, 150, 330, 180, 0, 240, 90, 300, 120]

function noteAppearance(note, theme) {
  const pitch = note % 12
  const octave = Math.floor(note / 12)
  const octaveOffset = octave - 5
  // Give C2 through C6 extra space within the full MIDI range.
  const middleOffset = Math.max(-2, Math.min(2, octaveOffset))
  const hue = (noteHues[pitch] + theme.noteRotation) % 360
  const lightness = mix(39, 67, octave / 10)
  // Convert the saturated HSL color to RGB for WebGL. Canvas uses HSL directly.
  const light = lightness / 100
  const chroma = Math.min(light, 1 - light)
  const color = [0, 8, 4].map(offset => {
    const channel = (offset + hue / 30) % 12
    return light - chroma * Math.max(-1, Math.min(channel - 3, 9 - channel, 1))
  })
  return {
    x: mix(0.13, 0.87, pitch / 11),
    y: 0.515 - 0.07 * octaveOffset - 0.04 * middleOffset,
    hue, lightness, color,
  }
}

// Each strike lives independently of the source that is currently sounding.
export function createOceanState(random = Math.random) {
  const voices = new Map()
  const drops = []
  const state = {
    voices, drops, theme: oceanThemes.original, time: 0, hue: random() * 360, swell: 0, light: 0, flow: 0,
  }
  let targetHue = state.hue
  let targetFlow = 0
  let lastChange = -Infinity
  let surge = 0
  let chord = false
  let attack = false

  function setVoice(id, sound, immediate = false, restore = false) {
    const old = voices.get(id)
    if (old) {
      old.sound = null
      voices.delete(id)
    }
    if (immediate) {
      for (let i = drops.length - 1; i >= 0; i--) {
        if (drops[i].id === id) drops.splice(i, 1)
      }
    }
    if (sound) {
      // Keep the attack independent of later aftertouch and pedal changes.
      const force = sound.expression?.velocity ?? 0.52
      const note = sound.note
      const drop = {
        ...noteAppearance(note, state.theme), id, note, sound, force, age: restore ? 2 : 0, fresh: !restore,
        size: (1.14 - note / 440) * (0.74 + force * 0.42),
        seed: random() * 1000, strength: 1, depth: 0,
      }
      voices.set(id, drop)
      drops.push(drop)
      if (!restore) attack = true
    }
    // Check only on changes. Releases can change the label but never launch a swell.
    const pitches = new Set()
    for (const drop of voices.values()) pitches.add(drop.sound.note % 12)
    chord = pitches.size >= 3 || (pitches.size === 2 && identifyChord([...pitches]).color !== 'neutral')
    if (sound && !restore && chord && state.time - lastChange > 0.16) {
      lastChange = state.time
      targetHue += (random() > 0.5 ? 1 : -1) * (65 + random() * 95)
      targetFlow = random() * 2 - 1
      surge = 1
    }
  }

  function setTheme(theme = oceanThemes.original) {
    if (theme === state.theme) return
    state.theme = theme
    for (const drop of drops) Object.assign(drop, noteAppearance(drop.note, theme))
  }

  function clearVoices(prefix) {
    for (const id of voices.keys()) {
      if (id.startsWith(prefix)) setVoice(id, null, true)
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      if (drops[i].id.startsWith(prefix)) drops.splice(i, 1)
    }
  }

  function advance(dt, still = false) {
    if (!still) state.time += dt
    let energy = 0
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i]
      const expression = drop.sound?.expression
      const deep = expression?.held === false
      if (still) {
        drop.age = 2
        drop.fresh = false
      } else if (!drop.fresh) drop.age += dt
      drop.depth = still ? Number(deep) : approach(drop.depth, Number(deep), 4, dt)
      if (drop.sound) {
        drop.strength = (0.55 + 0.45 * drop.force + (expression?.pressure ?? 0) * 0.22) * (1 - 0.58 * drop.depth)
        energy += drop.strength
      } else {
        drop.strength *= still ? 0 : Math.exp(-dt * 1.15)
        if (drop.strength < 0.012 || (i < drops.length - 48 && !drop.fresh)) drops.splice(i, 1)
      }
    }
    const level = 1 - Math.exp(-energy * 0.56)
    if (still) surge = 0
    const target = Math.max(chord ? level : 0, surge)
    state.swell = still ? target : approach(state.swell, target, target > state.swell ? 5 : 0.74, dt)
    state.light = still ? level : approach(state.light, level, attack ? 25 : 1.2, dt)
    state.hue = still ? targetHue : approach(state.hue, targetHue, 2.1, dt)
    state.flow = still ? targetFlow : approach(state.flow, targetFlow, 1.3, dt)
    surge *= Math.exp(-dt * 0.95)
    attack = false
  }

  return Object.assign(state, { setVoice, clearVoices, setTheme, advance })
}

// Damped wave equation. The grid measures distance along the water plane,
// so a circular disturbance projects to an ellipse on screen.
export function createWater(aspect) {
  const scale = 240 / Math.max(aspect, 1.55)
  const width = Math.max(24, Math.round(scale * aspect))
  const height = Math.round(scale * 1.55)
  let field = new Float32Array(width * height)
  let previous = new Float32Array(field.length)
  const damping = new Float32Array(field.length)
  const pixels = new Uint8Array(field.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y)
      damping[x + y * width] = 0.984 - 0.1 * Math.max(0, 1 - edge / 9)
    }
  }

  function disturb(drop) {
    const x = drop.x * width
    const y = drop.y * height
    const radius = 1.3 + drop.size * 1.35
    for (let j = Math.max(1, Math.floor(y) - 8); j <= Math.min(height - 2, y + 8); j++) {
      for (let i = Math.max(1, Math.floor(x) - 8); i <= Math.min(width - 2, x + 8); i++) {
        const r = ((i - x) ** 2 + (j - y) ** 2) / (radius * radius)
        field[i + j * width] += (r - 1) * Math.exp(-r) * (0.38 + drop.force * 0.92)
      }
    }
  }

  function step() {
    for (let y = 1; y < height - 1; y++) {
      for (let i = y * width + 1; i < (y + 1) * width - 1; i++) {
        const h = field[i]
        const laplacian = field[i - 1] + field[i + 1] + field[i - width] + field[i + width] - 4 * h
        previous[i] = h + (h - previous[i] + 0.31 * laplacian) * damping[i]
      }
    }
    ;[previous, field] = [field, previous]
  }

  function pack() {
    for (let i = 0; i < field.length; i++) {
      pixels[i] = Math.max(0, Math.min(255, 128 + field[i] * 115))
    }
    return pixels
  }

  return { width, height, disturb, step, pack, get field() { return field } }
}
