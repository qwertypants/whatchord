import assert from 'node:assert/strict'
import test from 'node:test'
import { beadRadius, jetProfile, profileLength } from '../src/ocean-jet.js'

test('strike intensity controls the bead shape, jet height and size across all MIDI velocities', () => {
  const surface = new Float32Array(profileLength)
  let lastRadius = 0
  let lastPeak = 0
  for (let velocity = 1; velocity <= 127; velocity++) {
    const force = velocity / 127
    const radius = beadRadius(force, 800)
    const { stretch, taper } = jetProfile(0.423, force, surface)
    assert.ok(radius > lastRadius && surface[1] > lastPeak)
    assert.ok(stretch > 0 && taper < 1)
    lastRadius = radius
    lastPeak = surface[1]
  }
  const soft = jetProfile(0.423, 0.18, surface)
  const medium = jetProfile(0.423, 0.52, surface)
  const hard = jetProfile(0.423, 0.95, surface)
  assert.ok(soft.stretch < 0.8)
  assert.ok(Math.abs(medium.stretch - 1) < 0.15)
  assert.ok(hard.stretch > 1.5 && hard.taper > medium.taper)
  const falling = jetProfile(0.85, 0.95, surface)
  assert.ok(Math.abs(falling.stretch - 1) < 0.1 && falling.taper === 0)
})

test('the splash stays round and joins the water gradually throughout the rebound', () => {
  const surface = new Float32Array(profileLength)
  for (const force of [0, 0.5, 1]) {
    for (let frame = 0; frame <= 240; frame++) {
      const { lift } = jetProfile(frame / 240, force, surface)
      if (!lift) continue
      assert.equal(surface[0], 0)
      assert.equal(surface[3], 1)
      for (let i = 4; i < surface.length; i += 4) {
        assert.ok(surface[i] > 0, 'the neck must not fold through its axis')
        assert.ok(Math.abs(Math.hypot(surface[i + 2], surface[i + 3]) - 1) < 1e-5)
      }
      assert.ok(surface.at(-4) > 6 * surface[32], 'the foot spreads beyond the shaft')
      assert.ok(surface.at(-3) < 0.001, 'the outer ring meets the pool')
      assert.ok(surface.at(-1) > 0.999, 'the outer ring is nearly horizontal')
    }
  }
})

test('the bead separates as the column recoils, then returns after the column settles', () => {
  const surface = new Float32Array(profileLength)
  const sample = t => {
    const { center, bead, stretch } = jetProfile(t, 0.8, surface)
    return { height: surface[1], bottom: center - bead * stretch }
  }
  const attached = sample(0.35)
  const free = sample(0.56)
  const landing = sample(0.94)
  assert.ok(attached.bottom < attached.height)
  assert.ok(free.height < attached.height)
  assert.ok(free.bottom > attached.height)
  assert.equal(landing.height, 0)
  assert.ok(landing.bottom < 0)
})
