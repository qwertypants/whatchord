import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '@tonaljs/chord-type'
import { identifyChord, noteName } from '../src/chords.js'
import { trackMidi } from '../src/midi.js'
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
