import { all } from '@tonaljs/chord-type'

const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

// Keep familiar chord names and inversions prominent when the same notes
// also match a less common formula.
const familiarNames = new Map([
  ['M', ' major'],
  ['m', ' minor'],
  ['dim', ' diminished'],
  ['aug', ' augmented'],
  ['sus2', 'sus2'],
  ['sus4', 'sus4'],
  ['6', '6'],
  ['m6', 'm6'],
  ['7', '7'],
  ['maj7', 'maj7'],
  ['m7', 'm7'],
  ['mMaj7', 'm(maj7)'],
  ['m7b5', 'm7♭5'],
  ['dim7', 'dim7'],
])
const familiarOrder = [...familiarNames.keys()]
const readableSymbols = new Map([['Madd9', 'add9'], ['mMaj7', 'm(maj7)']])
const shapes = all().map(type => {
  const symbol = type.aliases[0]
  const rank = familiarOrder.indexOf(symbol)
  const notation = readableSymbols.get(symbol) ?? symbol.replaceAll('#', '♯').replace(/b(?=\d)/g, '♭')
  const dominant = type.intervals.includes('3M') && type.intervals.includes('7m')
  const tense = dominant || symbol.includes('sus') || ['Diminished', 'Augmented'].includes(type.quality)
  return {
    suffix: familiarNames.get(symbol) ?? notation,
    shorthand: symbol === 'M' ? '' : notation,
    color: tense ? 'tense' : type.quality.toLowerCase(),
    rank: rank < 0 ? familiarOrder.length : rank,
    mask: type.chroma.split('').reduce((mask, bit, interval) => mask | (Number(bit) << interval), 0),
  }
}).sort((a, b) => a.rank - b.rank)

export function noteName(note, octave = false) {
  return names[note % 12] + (octave ? Math.floor(note / 12) - 1 : '')
}

export function identifyChord(notes) {
  if (!notes.length) return { name: 'Play a chord', shorthand: '', alternatives: [], color: 'neutral' }

  const bass = Math.min(...notes) % 12
  const pitches = new Set(notes.map(note => note % 12))
  if (pitches.size === 1) return { name: noteName(bass), shorthand: '', alternatives: [], color: 'single' }

  const roots = [bass, ...[...pitches].filter(root => root !== bass).sort((a, b) => a - b)]
  const matches = []
  for (const root of roots) {
    const mask = [...pitches].reduce((bits, pitch) => bits | (1 << ((pitch - root + 12) % 12)), 0)
    for (const shape of shapes) {
      if (shape.mask !== mask) continue
      const inversion = root === bass ? '' : '/' + noteName(bass)
      matches.push({
        name: noteName(root) + shape.suffix + inversion,
        shorthand: noteName(root) + shape.shorthand + inversion,
        color: shape.color,
        rank: shape.rank,
        inversion,
      })
    }
  }

  matches.sort((a, b) => {
    const familiarity = Number(a.rank >= familiarOrder.length) - Number(b.rank >= familiarOrder.length)
    return familiarity || Number(Boolean(a.inversion)) - Number(Boolean(b.inversion)) || a.rank - b.rank
  })
  const [name = 'No chord match', ...alternatives] = new Set(matches.map(match => match.name))
  const shorthand = matches[0]?.shorthand ?? ''
  return { name, shorthand: shorthand === name ? '' : shorthand, alternatives, color: matches[0]?.color ?? 'neutral' }
}
