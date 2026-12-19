import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '@tonaljs/chord-type'
import { identifyChord, noteName } from '../src/chords.js'
import { controlValue, trackMidi } from '../src/midi.js'
import { createNotes } from '../src/notes.js'

test('names chords, inversions, doubled pitches, and unmatched notes', () => {
  const cases = [
    [[], 'Play a chord'],
    [[60, 72], 'C'],
    [[72, 64, 60, 67], 'C major'],
    [[57, 60, 64], 'A minor'],
    [[55, 59, 62, 65], 'G7'],
    [[64, 67, 72], 'C major/E'],
    [[60, 62, 67], 'Csus2'],
    [[57, 60, 64, 67], 'Am7'],
    [[60, 64, 67, 69], 'C6'],
    [[60, 67], 'C5'],
    [[60, 64, 67, 74], 'Cadd9'],
    [[60, 64, 67, 70, 74, 81], 'C13'],
    [[60, 64, 67, 70, 73], 'C7♭9'],
    [[60, 61, 62], 'No chord match'],
  ]
  for (const [notes, expected] of cases) assert.equal(identifyChord(notes).name, expected)
  assert.equal(identifyChord([60, 63, 67]).shorthand, 'Cm')
  assert.equal(identifyChord([64, 67, 72]).shorthand, 'C/E')
  assert.equal(identifyChord([63, 66, 69]).shorthand, 'E♭dim')
  assert.equal(identifyChord([60, 67]).shorthand, '')
  assert.equal(identifyChord([72]).shorthand, '')
})

test('recognizes every catalog type in every key and bass position', () => {
  const display = new Map([
    ['M', ' major'], ['m', ' minor'], ['dim', ' diminished'],
    ['aug', ' augmented'], ['mMaj7', 'm(maj7)'], ['Madd9', 'add9'],
  ])
  for (const type of all()) {
    const symbol = type.aliases[0]
    const suffix = display.get(symbol) ?? symbol.replaceAll('#', '♯').replace(/b(?=\d)/g, '♭')
    for (let root = 60; root < 72; root++) {
      const voicing = [...type.chroma].flatMap((bit, interval) => bit === '1' ? [root + interval] : [])
      for (const bass of voicing) {
        const result = identifyChord([...voicing, bass - 12])
        const expected = noteName(root) + suffix + (bass === root ? '' : '/' + noteName(bass))
        assert.ok([result.name, ...result.alternatives].includes(expected), expected)
      }
    }
  }
})

test('classifies the displayed chord for the background tint', () => {
  const cases = [
    [[], 'neutral'],
    [[72], 'single'],
    [[64, 67, 72], 'major'],
    [[60, 63, 67], 'minor'],
    [[60, 64, 67, 70], 'tense'],
    [[60, 63, 66], 'tense'],
    [[60, 64, 68], 'tense'],
    [[60, 65, 67], 'tense'],
    [[60, 61, 62], 'neutral'],
  ]
  for (const [notes, color] of cases) assert.equal(identifyChord(notes).color, color)
})

test('releases a pitch only when every source holding it is released', () => {
  let changes
  const notes = createNotes((...args) => { changes = args })
  notes.start('key:KeyA', 60)
  assert.deepEqual(changes, [[60], [60], []])
  notes.start('pointer:1', 60)
  notes.stop('key:KeyA')
  assert.deepEqual(changes, [[60], [], []])
  notes.clear('pointer:')
  assert.deepEqual(changes, [[], [], [60]])
})

test('MIDI handles velocity zero, per-channel sustain, retrigger, and disconnect', () => {
  let active
  const notes = createNotes(current => { active = current })
  const tracker = trackMidi(notes, 'midi:0:')
  notes.start('key:KeyA', 60)
  tracker.message([0x92, 40, 100])
  tracker.message([0xb2, 64, 127])
  tracker.message([0x92, 40, 0])
  assert.deepEqual(active, [40, 60])
  tracker.message([0xb1, 64, 0])
  assert.deepEqual(active, [40, 60])
  tracker.message([0x92, 40, 90])
  tracker.message([0xb2, 64, 0])
  assert.deepEqual(active, [40, 60])
  tracker.message([0x82, 40, 64])
  assert.deepEqual(active, [60])
  tracker.message([0x90, 88, 100])
  tracker.clear()
  assert.deepEqual(active, [60])
})

test('MIDI keeps each performance voice and its expression independent', () => {
  const attacks = []
  const notes = createNotes(() => {}, (source, voice) => {
    if (voice) attacks.push([source, voice])
  })
  const piano = trackMidi(notes, 'piano:', { port: 0 })
  const other = trackMidi(notes, 'other:', { port: 1 })
  piano.message([0x90, 60, 20])
  piano.message([0x91, 60, 90])
  other.message([0x90, 60, 127])
  const [quiet, strong, secondInput] = attacks.map(([, voice]) => voice.expression)
  assert.equal(quiet.velocity, 20 / 127)
  assert.equal(strong.velocity, 90 / 127)
  assert.equal(secondInput.channel.port, 1)

  piano.message([0xa0, 60, 100])
  piano.message([0xd0, 74])
  piano.message([0xe0, 127, 127])
  piano.message([0xb0, 10, 48])
  piano.message([0xb0, 42, 60])
  piano.message([0xb0, 32, 3])
  piano.message([0xc0, 18])
  assert.equal(quiet.pressure, 100 / 127)
  assert.equal(quiet.channel.pressure, 74 / 127)
  assert.equal(quiet.channel.bend, 1)
  assert.equal(controlValue(quiet.channel, 10), (48 * 128 + 60) / 16383)
  assert.equal(quiet.channel.program, 18)
  assert.equal(quiet.channel.bank, 3)
  assert.equal(strong.pressure, 0)
  assert.equal(strong.channel.bend, 0)
  assert.equal(secondInput.channel.bend, 0)

  piano.message([0xb0, 64, 125])
  piano.message([0x80, 60, 95])
  assert.equal(quiet.held, false)
  assert.equal(quiet.releaseVelocity, 95 / 127)
  assert.equal([...notes.voices()].length, 3)
  piano.message([0x90, 60, 116])
  assert.equal(attacks.at(-1)[1].expression.velocity, 116 / 127)
  piano.message([0xb0, 120, 0])
  assert.deepEqual([...notes.voices()].map(([source]) => source), ['piano:1:60', 'other:0:60'])
})

test('MIDI handles sostenuto, MPE master controls, and an external clock', () => {
  const notes = createNotes(() => {})
  const tracker = trackMidi(notes, 'midi:')
  tracker.message([0xb0, 101, 0])
  tracker.message([0xb0, 100, 6])
  tracker.message([0xb0, 6, 3])
  tracker.message([0x91, 65, 90])
  tracker.message([0xb0, 66, 127])
  tracker.message([0x91, 69, 90])
  tracker.message([0x81, 65, 0])
  tracker.message([0x81, 69, 0])
  const [, held] = [...notes.voices()][0]
  assert.equal(held.note, 65)
  assert.equal(held.expression.channel.master.index, 0)
  assert.equal([...notes.voices()].length, 1)
  tracker.message([0xb0, 66, 0])
  assert.equal([...notes.voices()].length, 0)

  tracker.message([0xfa], 0)
  for (let i = 0; i <= 24; i++) tracker.message([0xf8], 20 * i)
  assert.equal(tracker.beat(480), 1)
  assert.ok(tracker.beat(540) < 1)
  tracker.message([0xfc], 555)
  assert.equal(tracker.beat(560), undefined)
})
