import './style.css'
import { identifyChord, noteName } from './chords.js'
import { enableAudio, playNote, releaseNote } from './audio.js'
import { createNotes } from './notes.js'
import { trackMidi } from './midi.js'

const keyboard = document.querySelector('#keyboard')
const chord = document.querySelector('#chord')
const noteList = document.querySelector('#notes')
const alternateNames = document.querySelector('#alternatives')
const hold = document.querySelector('#hold')
const connect = document.querySelector('#connect')
const midiStatus = document.querySelector('#midi-status')
const shortcuts = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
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
  for (const [note, key] of keys) {
    key.classList.toggle('active', active.includes(note))
    key.setAttribute('aria-pressed', String(active.includes(note)))
  }
})
chord.classList.add('idle')

function wakeAudio() {
  enableAudio().catch(() => {})
}

function toggleNote(note) {
  const source = 'hold:' + note
  if (notes.has(source)) notes.stop(source)
  else notes.start(source, note)
}

let whiteCount = 0
shortcuts.forEach((shortcut, index) => {
  const note = 60 + index
  const black = [1, 3, 6, 8, 10].includes(index)
  const key = document.createElement('button')
  key.type = 'button'
  key.className = 'key ' + (black ? 'black' : 'white')
  key.style.setProperty('--position', whiteCount)
  if (!black) whiteCount++
  key.setAttribute('aria-keyshortcuts', shortcut)
  key.setAttribute('aria-pressed', 'false')

  const label = document.createElement('span')
  label.textContent = noteName(note, true)
  const hint = document.createElement('kbd')
  hint.textContent = shortcut
  key.append(label, hint)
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
})

hold.addEventListener('click', () => {
  const enabled = hold.getAttribute('aria-pressed') !== 'true'
  hold.setAttribute('aria-pressed', String(enabled))
  if (!enabled) notes.clear('hold:')
})

const keyCodes = new Map(shortcuts.map((letter, index) => ['Key' + letter, 60 + index]))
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
  midiStatus.textContent = count ? (count === 1 ? 'MIDI connected' : count + ' MIDI inputs connected')
    : 'No MIDI device found'
}

connect.addEventListener('click', async () => {
  if (connect.getAttribute('aria-disabled') === 'true') return
  if (!navigator.requestMIDIAccess) {
    midiStatus.textContent = 'MIDI is unavailable in this browser'
    return
  }
  wakeAudio()
  connect.setAttribute('aria-disabled', 'true')
  midiStatus.textContent = 'Connecting…'
  try {
    const access = await navigator.requestMIDIAccess({ sysex: false })
    syncMidi(access)
    access.addEventListener('statechange', () => syncMidi(access))
    connect.textContent = 'MIDI enabled'
  } catch {
    midiStatus.textContent = 'Couldn’t access MIDI'
    connect.removeAttribute('aria-disabled')
  }
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const worker = new URL(import.meta.env.BASE_URL + 'sw.js', document.baseURI)
  navigator.serviceWorker.register(worker).catch(error => {
    console.warn('Offline setup failed', error)
  })
}
