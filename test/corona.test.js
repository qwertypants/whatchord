import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const bytes = await readFile(new URL('../src/corona.wasm', import.meta.url))
const { instance: { exports: wasm } } = await WebAssembly.instantiate(bytes, {})
const ptr = wasm.blood_alloc(480000 * 8, 8)
const data = new Float64Array(wasm.memory.buffer, ptr, 480000)

function frame(count, release = -1, bend = 0) {
  for (let i = 0; i < count; i++) {
    data.set([i % 128, 1, 0, release, bend, 1, 1, i % 16], i * 8)
  }
  const end = wasm.render(ptr, data.length, count, 2, 16/9, 5, 0, 1, 0, 0)
  assert.ok(end > 4104 && end <= data.length)
  const list = data.slice(4104, end)
  assert.ok(list.every(Number.isFinite))
  let cursor = 0
  while (cursor < list.length) cursor += 5 + 2 * Math.max(1, list[cursor])
  assert.equal(cursor, list.length)
  return list
}

test('Corona renders independent voices and pitch bends, then settles after release', () => {
  const idle = frame(0)
  assert.ok(frame(1).length > idle.length)
  assert.notDeepEqual(frame(1), frame(1, -1, 1))
  assert.ok(frame(3, 1).length > idle.length)
  assert.deepEqual(frame(3, 0), idle)
})

test('Corona display list fits at maximum polyphony and both detail levels', () => {
  for (const n of [20, 21, 128, 512]) frame(n)
})

test('Event Horizon changes palette and camera with harmony and sustains dust trails', () => {
  function play(notes, pedal = 0) {
    notes.forEach((note, i) => data.set([note, 0.8, 0, -1, 0, 0, 0, 0], 8*i))
    wasm.render(ptr, data.length, notes.length, 1, 0.5, 10, 0, 0.25, 0, pedal)
    const hue = data[4098], expansion = data[4102]
    wasm.render(ptr, data.length, 0, 1.02, 0.5, 10, 0, 0.25, 0.02, pedal)
    return { hue, expansion, persistence: data[4103] }
  }
  const major = play([60,64,67])
  const minor = play([60,63,67])
  assert.ok(major.expansion > 0 && minor.expansion < 0)
  assert.equal(new Set([major.hue, minor.hue, play([60]).hue, play([60,61]).hue]).size, 4)
  assert.ok(play([], 1).persistence > play([]).persistence)
})

test('Blood projects the full particle field and reduces detail under load', () => {
  const size = 640 * 360
  const buffer = wasm.blood_alloc(size * 4, 8)
  assert.equal(wasm.dust(buffer, size, 640, 360, 1, 0.5, 0.3, 250, 1, 0), 153600)
  assert.ok(new Uint32Array(wasm.memory.buffer, buffer, size).some(pixel => pixel !== 0xff000000))
  assert.equal(wasm.dust(buffer, size, 640, 360, 2, 0.5, 0.3, 250, 0, 200), 30720)
})
