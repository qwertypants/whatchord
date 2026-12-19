import './style.css'
import { gsap } from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { identifyChord, noteName } from './chords.js'
import { enableAudio, playNote, releaseNote } from './audio.js'
import { createNotes } from './notes.js'
import { trackMidi } from './midi.js'
import { createNoteVisual } from './note-visual.js'

gsap.registerPlugin(SplitText)

const keyboard = document.querySelector('#keyboard')
const viewport = document.querySelector('#keyboard-viewport')
const chord = document.querySelector('#chord')
const chordSymbol = document.querySelector('#chord-symbol')
const chordLabel = document.querySelector('.chord-label')
const readout = document.querySelector('.readout')
const idleScene = document.querySelector('.idle-scene')
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const darkTheme = window.matchMedia('(prefers-color-scheme: dark)')
const forcedColors = window.matchMedia('(forced-colors: active)')
const page = document.documentElement
const visualToggle = document.querySelector('#visual-mode')
const settings = document.querySelector('#settings')
const pianoHelp = document.querySelector('#piano-help')
const visualHelp = document.querySelector('#visual-help')
const noteVisual = createNoteVisual(document.querySelector('#note-visual'), reducedMotion)
const noteList = document.querySelector('#notes')
const scaleList = document.querySelector('#scale-notes')
const scaleMode = document.querySelector('#scale-mode')
const alternateNames = document.querySelector('#alternatives')
const hold = document.querySelector('#hold')
const connect = document.querySelector('#connect')
const midiStatus = document.querySelector('#midi-status')
const shortcuts = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
const middleC = 60
const highestMidiNote = 127
const scaleIntervals = {
  major: [2, 4, 5, 7, 9, 11],
  minor: [2, 3, 5, 7, 8, 10],
}
const keyCodes = new Map(shortcuts.map((letter, index) => ['Key' + letter, middleC + index]))
const keys = new Map()
const pointers = new Map()
const midiInputs = new Map()
let soundingNotes = []
let guidedNotes = []
let visualMode = false
let pianoScroll = 0
let pageTint = 'neutral'
let chordTransition
let chordSplit
let outgoingChord
let chordFrame = 0
let pendingChord

function setText(element, text) {
  if (element.textContent === text) return false
  element.textContent = text
  return true
}

function fitChordLabel() {
  chordLabel.style.removeProperty('--chord-fit')
  const width = chordLabel.offsetWidth
  if (width > readout.clientWidth) {
    chordLabel.style.setProperty('--chord-fit', readout.clientWidth / (width + 1))
  }
}

fitChordLabel()
new ResizeObserver(() => {
  clearChordTransition()
  fitChordLabel()
}).observe(readout)

function clearChordTransition() {
  chordTransition?.kill()
  chordTransition = undefined
  chordSplit?.revert()
  chordSplit = undefined
  outgoingChord?.remove()
  outgoingChord = undefined
  chordSymbol.style.removeProperty('transform')
  chordSymbol.style.removeProperty('opacity')
}

function renderChord(animate) {
  if (chordFrame) cancelAnimationFrame(chordFrame)
  chordFrame = 0
  if (!pendingChord) return
  const { name, shorthand, idle } = pendingChord
  pendingChord = undefined
  if (chord.textContent === name && chordSymbol.textContent === shorthand) return

  // Capture even an in-flight label so rapid notes continue from the visible pose.
  const previous = animate && !chord.classList.contains('idle') ? chordLabel.cloneNode(true) : null
  clearChordTransition()
  setText(chord, name)
  chord.classList.toggle('idle', idle)
  idleScene.toggleAttribute('data-active', idle)
  setText(chordSymbol, shorthand)
  chordSymbol.hidden = !shorthand
  fitChordLabel()
  if (!animate) return

  try {
    chordTransition = gsap.timeline({ onComplete: clearChordTransition, defaults: { overwrite: 'auto' } })
    if (previous) {
      previous.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'))
      previous.classList.add('outgoing')
      previous.setAttribute('aria-hidden', 'true')
      chordLabel.before(previous)
      outgoingChord = previous
      chordTransition.to(previous, { y: -12, scale: 0.97, opacity: 0, duration: 0.19, ease: 'power2.in' }, 0)
    }
    if (idle) return
    chordSplit = SplitText.create(chord, { type: 'chars', tag: 'span', aria: 'auto' })
    chordTransition.from(chordSplit.chars, {
      yPercent: 25,
      rotation: index => index % 2 ? 7 : -7,
      scale: 0.9,
      opacity: 0,
      duration: 0.34,
      ease: 'back.out(1.6)',
      stagger: { amount: 0.09, from: 'center' },
    }, 0.055)
    if (shorthand) {
      chordTransition.from(chordSymbol, {
        y: 7, scale: 0.82, opacity: 0, duration: 0.29, ease: 'back.out(1.8)',
      }, 0.14)
    }
  } catch {
    clearChordTransition()
  }
}

function settleMotion() {
  clearChordTransition()
  renderChord(false)
  const targets = keyboard.querySelectorAll('.key > span')
  gsap.killTweensOf(targets)
  gsap.set(targets, { clearProps: 'opacity,transform' })
  updatePageTint(false)
}

function updatePageTint(animate) {
  gsap.killTweensOf(page, 'backgroundColor,--water-glow')
  if (visualMode || forcedColors.matches || (!animate && pageTint === 'neutral')) {
    page.style.removeProperty('background-color')
    page.style.removeProperty('--water-glow')
    return
  }
  const palette = getComputedStyle(page)
  const color = token => (palette.getPropertyValue(token + '-' + pageTint) || palette.getPropertyValue(token)).trim()
  const colors = { backgroundColor: color('--page'), '--water-glow': color('--glow') }
  if (!animate || reducedMotion.matches) {
    gsap.set(page, colors)
    return
  }
  gsap.to(page, {
    ...colors, duration: 0.65, ease: 'sine.inOut', overwrite: 'auto',
  })
}

reducedMotion.addEventListener('change', settleMotion)
darkTheme.addEventListener('change', () => updatePageTint(false))
forcedColors.addEventListener('change', () => updatePageTint(false))
window.addEventListener('pagehide', settleMotion)

const notes = createNotes((active, started, stopped) => {
  soundingNotes = active
  stopped.forEach(releaseNote)
  started.forEach(playNote)
  const { name, shorthand, alternatives, color } = identifyChord(active)
  if (color !== pageTint) {
    pageTint = color
    if (!visualMode) updatePageTint(true)
  }
  pendingChord = { name, shorthand, idle: !active.length }
  if (visualMode) {
    if (started.length || stopped.length) noteVisual.setNotes(active)
  } else if (reducedMotion.matches) renderChord(false)
  else if (!chordFrame) chordFrame = requestAnimationFrame(() => renderChord(true))
  setText(alternateNames, alternatives.length ? 'Also matches ' + alternatives.join(' · ') : '')
  alternateNames.hidden = !alternatives.length
  setText(noteList, active.map(note => noteName(note, true)).join(' · '))
  for (const note of stopped) setKeyPressed(note, false)
  for (const note of started) setKeyPressed(note, true)
  const guideChanged = updateScaleGuide()
  if (started.length || (guideChanged && guidedNotes.length)) {
    revealNotes(guidedNotes.length ? [...active, ...guidedNotes] : active, started.at(-1) ?? active[0])
  }
})

function updateScaleGuide() {
  const root = soundingNotes.length === 1 ? soundingNotes[0] : undefined
  const intervals = scaleIntervals[scaleMode.value]
  const scaleNotes = root !== undefined && intervals ? intervals.map(interval => root + interval) : []
  const triadNotes = scaleNotes.length ? [scaleNotes[1], scaleNotes[3]] : []
  const next = scaleNotes.filter(note => note <= highestMidiNote)
  for (const note of guidedNotes) keys.get(note).classList.remove('scale-guide', 'triad-guide')
  for (const note of next) {
    keys.get(note).classList.add(triadNotes.includes(note) ? 'triad-guide' : 'scale-guide')
  }
  const changed = next.length !== guidedNotes.length || next.some((note, index) => note !== guidedNotes[index])
  guidedNotes = next
  scaleList.hidden = !next.length
  if (next.length) {
    const name = scaleMode.selectedOptions[0].textContent.toLowerCase()
    const scale = [root, ...scaleNotes].map(note => noteName(note)).join(' ')
    const triad = [root, ...triadNotes].map(note => noteName(note)).join(' ')
    setText(scaleList, noteName(root) + ' ' + name + ' scale · ' + scale + ' · Triad ' + triad)
  }
  return changed
}

scaleMode.addEventListener('change', () => {
  if (updateScaleGuide() && guidedNotes.length) revealNotes([...soundingNotes, ...guidedNotes], soundingNotes[0])
})

function setKeyPressed(note, pressed) {
  const key = keys.get(note)
  key.classList.toggle('active', pressed)
  key.setAttribute('aria-pressed', String(pressed))
  if (pressed && !visualMode && !reducedMotion.matches) {
    gsap.fromTo(key.firstElementChild, { y: 5 }, {
      y: 0, duration: 0.18, ease: 'power2.out',
      overwrite: 'auto', clearProps: 'transform',
    })
  }
}

function revealNotes(active, latest) {
  if (visualMode) return
  const octaveStart = latest - latest % 12
  const octaveEnd = Math.min(octaveStart + 11, highestMidiNote)
  const keyboardLeft = keyboard.getBoundingClientRect().left
  const width = viewport.clientWidth

  const ranges = [
    [Math.min(active[0], octaveStart), Math.max(active.at(-1), octaveEnd)],
    [active[0], active.at(-1)],
    [octaveStart, octaveEnd],
    [latest, latest],
  ]
  for (const [first, last] of ranges) {
    const left = Math.floor(keys.get(first).getBoundingClientRect().left - keyboardLeft)
    const right = Math.ceil(keys.get(last).getBoundingClientRect().right - keyboardLeft)
    if (right - left > width) continue
    if (left < viewport.scrollLeft) viewport.scrollLeft = left
    else if (right > viewport.scrollLeft + width) viewport.scrollLeft = right - width
    break
  }
}

function wakeAudio() {
  enableAudio().catch(() => {})
}

function toggleNote(note) {
  const source = 'hold:' + note
  if (notes.has(source)) notes.stop(source)
  else notes.start(source, note)
}

let whiteCount = 0
// Render the full MIDI range so incoming notes always have a matching key.
for (let note = 0; note <= highestMidiNote; note++) {
  const shortcut = shortcuts[note - middleC]
  const black = [1, 3, 6, 8, 10].includes(note % 12)
  const key = document.createElement('button')
  key.type = 'button'
  key.className = 'key ' + (black ? 'black' : 'white')
  key.style.setProperty('--position', whiteCount)
  if (!black) whiteCount++
  if (shortcut) key.setAttribute('aria-keyshortcuts', shortcut)
  key.setAttribute('aria-pressed', 'false')

  const label = document.createElement('span')
  label.textContent = noteName(note, true)
  key.append(label)
  if (shortcut) {
    const hint = document.createElement('kbd')
    hint.textContent = shortcut
    key.append(hint)
  }
  key.addEventListener('pointerdown', event => {
    if (event.button !== 0) return
    event.preventDefault()
    wakeAudio()
    key.focus({ preventScroll: true })
    if (hold.getAttribute('aria-pressed') === 'true') {
      if (key.hasPointerCapture(event.pointerId)) key.releasePointerCapture(event.pointerId)
      return
    }
    key.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, key)
    notes.start('pointer:' + event.pointerId, note)
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    key.addEventListener(type, event => {
      if (pointers.get(event.pointerId) !== key) return
      pointers.delete(event.pointerId)
      notes.stop('pointer:' + event.pointerId)
    })
  }
  key.addEventListener('click', event => {
    if (event.detail !== 0 && hold.getAttribute('aria-pressed') !== 'true') return
    wakeAudio()
    hold.setAttribute('aria-pressed', 'true')
    toggleNote(note)
  })
  keys.set(note, key)
  keyboard.append(key)
}
keyboard.style.setProperty('--white-count', whiteCount)
viewport.scrollLeft = keys.get(middleC).offsetLeft

if (noteVisual) {
  visualToggle.addEventListener('click', () => {
    visualMode = !visualMode
    if (visualMode) pianoScroll = viewport.scrollLeft
    visualToggle.setAttribute('aria-pressed', String(visualMode))
    page.toggleAttribute('data-visual-mode', visualMode)
    viewport.hidden = visualMode
    readout.hidden = visualMode
    pianoHelp.hidden = visualMode
    visualHelp.hidden = !visualMode

    if (visualMode) {
      pointers.clear()
      notes.clear('pointer:')
      settleMotion()
      noteVisual.show(soundingNotes)
    } else {
      noteVisual.hide()
      notes.clear('key:')
      settleMotion()
      viewport.scrollLeft = pianoScroll
      if (soundingNotes.length) revealNotes([...soundingNotes, ...guidedNotes], soundingNotes.at(-1))
    }
  })
} else visualToggle.hidden = true

hold.addEventListener('click', () => {
  const enabled = hold.getAttribute('aria-pressed') !== 'true'
  hold.setAttribute('aria-pressed', String(enabled))
  if (!enabled) notes.clear('hold:')
})

window.addEventListener('keydown', event => {
  if (!keyCodes.has(event.code) || event.ctrlKey || event.altKey || event.metaKey) return
  if (visualMode ? settings.matches(':popover-open') : !event.composedPath().includes(keyboard)) return
  event.preventDefault()
  if (event.repeat) return
  wakeAudio()
  notes.start('key:' + event.code, keyCodes.get(event.code))
})
keyboard.addEventListener('focusout', event => {
  if (!keyboard.contains(event.relatedTarget)) notes.clear('key:')
})
settings.addEventListener('beforetoggle', event => {
  if (visualMode && event.newState === 'open') notes.clear('key:')
})
window.addEventListener('keyup', event => {
  const source = 'key:' + event.code
  if (notes.has(source)) notes.stop(source)
})

function releaseTransientNotes() {
  pointers.clear()
  notes.clear('pointer:')
  notes.clear('key:')
  for (const { tracker } of midiInputs.values()) tracker.clear()
}
window.addEventListener('blur', releaseTransientNotes)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseTransientNotes()
})

let nextInput = 0

function setMidiStatus(state, text) {
  midiStatus.dataset.state = state
  setText(midiStatus, text)
}

function syncMidi(access) {
  const available = new Map([...access.inputs].filter(([, port]) => port.state === 'connected'))
  for (const [id, input] of midiInputs) {
    if (available.get(id) === input.port) continue
    input.port.onmidimessage = null
    input.tracker.clear()
    midiInputs.delete(id)
  }
  for (const [id, port] of available) {
    if (midiInputs.has(id)) continue
    const tracker = trackMidi(notes, 'midi:' + nextInput++ + ':')
    port.onmidimessage = event => {
      if (!document.hidden) tracker.message(event.data)
    }
    midiInputs.set(id, { port, tracker })
  }
  const count = midiInputs.size
  if (count) {
    setMidiStatus('connected', count === 1 ? 'MIDI connected' : count + ' MIDI inputs connected')
  } else {
    setMidiStatus('waiting', 'Waiting for MIDI device')
  }
}

connect.addEventListener('click', async () => {
  if (connect.getAttribute('aria-disabled') === 'true') return
  if (!navigator.requestMIDIAccess) {
    setMidiStatus('error', 'MIDI is unavailable in this browser')
    return
  }
  wakeAudio()
  connect.setAttribute('aria-disabled', 'true')
  setMidiStatus('waiting', 'Connecting to MIDI…')
  try {
    const access = await navigator.requestMIDIAccess({ sysex: false })
    access.addEventListener('statechange', () => syncMidi(access))
    syncMidi(access)
    connect.textContent = 'MIDI enabled'
  } catch {
    setMidiStatus('error', 'Couldn’t access MIDI')
    connect.removeAttribute('aria-disabled')
  }
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const worker = new URL(import.meta.env.BASE_URL + 'sw.js', document.baseURI)
  navigator.serviceWorker.register(worker).catch(error => {
    console.warn('Offline setup failed', error)
  })
}
