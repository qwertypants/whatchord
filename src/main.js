import './style.css'
import { identifyChord, noteName } from './chords.js'
import { enableAudio, playNote, releaseNote } from './audio.js'
import { createNotes } from './notes.js'
import { trackMidi } from './midi.js'

const keyboard = document.querySelector('#keyboard')
const viewport = document.querySelector('#keyboard-viewport')
const chord = document.querySelector('#chord')
const noteList = document.querySelector('#notes')
const alternateNames = document.querySelector('#alternatives')
const hold = document.querySelector('#hold')
const connect = document.querySelector('#connect')
const midiStatus = document.querySelector('#midi-status')
const shortcuts = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
const middleC = 60
const keyCodes = new Map(shortcuts.map((letter, index) => ['Key' + letter, middleC + index]))
const keys = new Map()
const pointers = new Map()
const midiInputs = new Map()

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text
}

const notes = createNotes((active, started, stopped) => {
  stopped.forEach(releaseNote)
  started.forEach(playNote)
  const { name, alternatives } = identifyChord(active)
  setText(chord, name)
  setText(alternateNames, alternatives.length ? 'Also matches ' + alternatives.join(' · ') : '')
  alternateNames.hidden = !alternatives.length
  chord.classList.toggle('idle', !active.length)
  setText(noteList, active.map(note => noteName(note, true)).join(' · '))
  for (const note of stopped) setKeyPressed(note, false)
  for (const note of started) setKeyPressed(note, true)
  if (started.length) revealNotes(active, started.at(-1))
})
chord.classList.add('idle')

function setKeyPressed(note, pressed) {
  const key = keys.get(note)
  key.classList.toggle('active', pressed)
  key.setAttribute('aria-pressed', String(pressed))
}

function revealNotes(active, latest) {
  const first = keys.get(active[0])
  const last = keys.get(active.at(-1))
  let left = first.offsetLeft
  let right = last.offsetLeft + last.offsetWidth
  const width = viewport.clientWidth
  if (right - left > width) {
    // A wide voicing cannot fit on screen. Follow the newly played note.
    const key = keys.get(latest)
    left = key.offsetLeft
    right = left + key.offsetWidth
  }
  if (left < viewport.scrollLeft) viewport.scrollLeft = left
  else if (right > viewport.scrollLeft + width) viewport.scrollLeft = right - width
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
for (let note = 0; note <= 127; note++) {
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

hold.addEventListener('click', () => {
  const enabled = hold.getAttribute('aria-pressed') !== 'true'
  hold.setAttribute('aria-pressed', String(enabled))
  if (!enabled) notes.clear('hold:')
})

keyboard.addEventListener('keydown', event => {
  if (!keyCodes.has(event.code) || event.ctrlKey || event.altKey || event.metaKey) return
  event.preventDefault()
  if (event.repeat) return
  wakeAudio()
  notes.start('key:' + event.code, keyCodes.get(event.code))
})
keyboard.addEventListener('focusout', event => {
  if (!keyboard.contains(event.relatedTarget)) notes.clear('key:')
})
window.addEventListener('keyup', event => {
  if (keyCodes.has(event.code)) notes.stop('key:' + event.code)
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
