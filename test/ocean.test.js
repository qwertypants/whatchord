import assert from 'node:assert/strict'
import test from 'node:test'
import { createOceanState, createWater } from '../src/ocean-state.js'
import { oceanThemes } from '../src/ocean-themes.js'
import { createNotes } from '../src/notes.js'
import { trackMidi } from '../src/midi.js'

function appearance({ x, y, hue, lightness, color }) {
  return { x, y, hue, lightness, color }
}

function performanceScene(seed = 71) {
  const ocean = createOceanState(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  const notes = createNotes(() => {}, ocean.setVoice)
  const midi = trackMidi(notes, 'midi:', { onSilence: ocean.clearVoices })
  function frames(count) {
    for (let i = 0; i < count; i++) {
      ocean.advance(1 / 60)
      for (const drop of ocean.drops) drop.fresh = false
    }
  }
  return { ocean, notes, play: midi.message, frames }
}

test('a chord keeps each strike intensity through pressure changes and pedal retriggers', () => {
  const { play, ocean, frames } = performanceScene()
  play([176, 64, 127])
  play([144, 60, 22])
  play([144, 64, 66])
  play([144, 67, 120])
  play([160, 60, 127])
  play([128, 60, 80])
  play([144, 60, 127])
  frames(3)
  const [soft, middle, hard, repeated] = ocean.drops
  assert.deepEqual(ocean.drops.map(d => d.force), [22, 66, 120, 127].map(v => v / 127))
  assert.ok(soft.size < middle.size && middle.size < hard.size)
  assert.ok(repeated.size > soft.size)
})

test('short taps and pedal retriggers each create an impact even within one frame', () => {
  const { play, ocean, frames } = performanceScene()
  play([144, 60, 10])
  play([144, 60, 0])
  play([176, 64, 127])
  play([144, 60, 70])
  play([128, 60, 10])
  play([144, 60, 120])
  assert.equal(ocean.voices.size, 1)
  assert.equal(ocean.drops.filter(d => d.fresh).length, 3)
  assert.ok(ocean.drops[0].force < ocean.drops[2].force)
  assert.deepEqual(ocean.drops.map(appearance), Array(3).fill(appearance(ocean.drops[0])))
  frames(1)
  assert.ok(ocean.drops.every(d => d.age === 0))
  frames(35)
  assert.equal(ocean.swell, 0)
  assert.equal(ocean.drops.length, 3)
})

test('rolling C major and changing to A minor keeps sustained notes beneath fresh strikes', () => {
  const { play, ocean, frames } = performanceScene()
  play([176, 64, 127])
  for (const note of [60, 64, 67]) {
    play([144, note, 95])
    frames(23)
  }
  assert.ok(ocean.swell > 0.6)
  for (const note of [60, 64, 67]) play([128, note, 0])
  frames(45)
  assert.ok(ocean.drops.every(d => d.depth > 0.9))
  const hue = ocean.hue
  for (const note of [57, 60, 64]) play([144, note, 95])
  frames(20)
  assert.ok(Math.abs(ocean.hue - hue) > 5)
  assert.equal(ocean.drops.length, 6)
  assert.ok(ocean.drops.slice(-3).every(d => d.depth === 0 && d.strength > ocean.drops[2].strength))
  play([176, 64, 0])
  assert.equal(ocean.voices.size, 3)
  assert.equal(ocean.drops.length, 6)
  for (const note of [57, 60, 64]) play([128, note, 0])
  frames(480)
  assert.equal(ocean.drops.length, 0)
  assert.ok(ocean.swell < 0.01 && ocean.light < 0.01)
})

test('octave doubles stay local while a recognized two-note chord can swell', () => {
  const { ocean, frames, notes } = performanceScene()
  notes.start('a', 60)
  notes.start('b', 72)
  frames(20)
  const [lower, higher] = ocean.drops
  assert.equal(lower.x, higher.x)
  assert.equal(lower.hue, higher.hue)
  assert.ok(higher.y < lower.y)
  assert.ok(higher.lightness > lower.lightness)
  assert.notDeepEqual(lower.color, higher.color)
  assert.equal(ocean.swell, 0)
  notes.start('c', 67)
  frames(20)
  assert.ok(ocean.swell > 0.5)
})

test('restoration, still mode and expression changes never replay a strike', () => {
  const { ocean, frames, play, notes } = performanceScene()
  play([144, 60, 90])
  play([160, 60, 65])
  play([224, 20, 72])
  assert.equal(ocean.drops.length, 1)
  const restored = createOceanState()
  for (const [id, voice] of notes.voices()) restored.setVoice(id, voice, false, true)
  assert.equal(restored.drops[0].fresh, false)
  assert.deepEqual(appearance(restored.drops[0]), appearance(ocean.drops[0]))
  ocean.advance(0, true)
  assert.equal(ocean.time, 0)
  assert.equal(ocean.drops[0].fresh, false)
  assert.ok(ocean.light > 0)
  frames(1)
  assert.ok(ocean.drops[0].age > 2)
  play([128, 60, 0])
  ocean.advance(0, true)
  assert.equal(ocean.drops.length, 0)
  assert.equal(ocean.light, 0)
})

test('sources are independent and a disconnect clears only its own effects', () => {
  const { ocean, frames, play, notes } = performanceScene()
  play([144, 60, 100])
  play([145, 60, 90])
  notes.start('key:A', 60)
  frames(3)
  assert.equal(ocean.voices.size, 3)
  play([176, 120, 0])
  assert.equal(ocean.voices.size, 2)
  ocean.clearVoices('midi:')
  assert.deepEqual(ocean.drops.map(d => d.id), ['key:A'])
})

test('the chromatic columns and their colors persist across performances', () => {
  function phrase(seed, velocity) {
    const { ocean, play, frames } = performanceScene(seed)
    for (let note = 60; note < 72; note++) play([144, note, velocity])
    frames(5)
    return ocean.drops
  }
  const notes = phrase(50, 95)
  const replay = phrase(70, 60)
  assert.deepEqual(notes.map(appearance), replay.map(appearance))
  assert.notDeepEqual(notes.map(d => d.seed), replay.map(d => d.seed))
  assert.equal(new Set(notes.map(d => d.hue)).size, 12)
  assert.ok(notes.slice(1).every((drop, i) => drop.x > notes[i].x && drop.y === notes[i].y))
})

test('switching Ocean themes recolors held notes and fading ripples in place', () => {
  const { ocean, play, frames } = performanceScene()
  play([144, 60, 95])
  frames(5)
  play([128, 60, 0])
  play([144, 72, 80])
  frames(3)
  const [released, held] = ocean.drops
  const positions = ocean.drops.map(({ x, y, age, seed }) => [x, y, age, seed])
  const original = ocean.drops.map(appearance)

  ocean.setTheme(oceanThemes.kelp)
  assert.equal(ocean.drops[0], released)
  assert.equal(ocean.drops[1], held)
  assert.deepEqual(ocean.drops.map(({ x, y, age, seed }) => [x, y, age, seed]), positions)
  assert.equal(released.hue, held.hue)
  assert.notEqual(held.hue, original[1].hue)
  assert.notDeepEqual(held.color, original[1].color)
  assert.equal(held.lightness, original[1].lightness)
  play([144, 60, 70])
  assert.deepEqual(appearance(ocean.drops[2]), appearance(released))

  ocean.setTheme(oceanThemes.original)
  assert.deepEqual(ocean.drops.slice(0, 2).map(appearance), original)
})

test('released trails remain bounded under rapid repeated attacks', () => {
  const { ocean, play, frames } = performanceScene()
  for (let i = 0; i < 500; i++) {
    play([144, 69, 100])
    frames(1)
  }
  assert.equal(ocean.voices.size, 1)
  assert.ok(ocean.drops.length <= 48)
})

test('the wave travels away from impact and loses energy at the edges', () => {
  const water = createWater(0.5)
  water.disturb({ x: 0.5, y: 0.5, size: 1, force: 1 })
  const sample = Math.floor(water.height / 2) * water.width + Math.floor(water.width / 2) + 15
  assert.equal(water.field[sample], 0)
  for (let i = 0; i < 27; i++) water.step()
  assert.ok(Math.abs(water.field[sample]) > 0.01)
  for (let i = 0; i < 760; i++) water.step()
  assert.ok(water.field.every(h => Math.abs(h) < 0.001))
  assert.equal(water.pack().length, water.width * water.height)
})
