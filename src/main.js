import { createCorona } from './corona.js'
import './style.css'
import { gsap } from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { identifyChord, noteName } from './chords.js'
import { enableAudio, playNote, releaseNote, setMuted } from './audio.js'
import { createNotes } from './notes.js'
import { trackMidi } from './midi.js'
import { createNoteVisual } from './note-visual.js'
import { createAfterimage } from './afterimage.js'
import { createOcean } from './ocean.js'
import { oceanThemes } from './ocean-themes.js'
import { createStageMotion } from './stage-motion.js'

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
const canvas = document.querySelector('#visual-stage')
const scene = document.querySelector('#visual-scene')
const oceanThemeControl = document.querySelector('#ocean-theme-control')
const oceanTheme = document.querySelector('#ocean-theme')
for (const [id, theme] of Object.entries(oceanThemes)) {
  oceanTheme.add(new Option(theme.name, id))
}
const visualChord = document.querySelector('.visual-chord')
const visualChordLine = visualChord.querySelector('.visual-chord-current')
const visualChordPrevious = visualChord.querySelector('.visual-chord-previous')
const visualChordName = document.querySelector('#visual-chord-name')
const visualChordSymbol = document.querySelector('#visual-chord-symbol')
const footer = document.querySelector('.keyboard-footer')
const settings = document.querySelector('#settings')
const pauseVisual = document.querySelector('#pause-visual')
const pianoHelp = document.querySelector('#piano-help')
const visualHelp = document.querySelector('#visual-help')
const afterimageHelp = document.querySelector('#afterimage-help')
const oceanHelp = document.querySelector('#ocean-help')
const intensityKeys = new Set()
const ribbons = createNoteVisual(document.querySelector('#note-visual'), reducedMotion, readMidiBeat)
let noteVisual = ribbons
let ocean
let afterimage
let corona
const sceneKey = 'whatchord.visualScene'
const oceanThemeKey = 'whatchord.oceanTheme'
try {
  const savedScene = localStorage.getItem(sceneKey)
  if (Array.from(scene.options).some(option => option.value === savedScene)) scene.value = savedScene
  const theme = localStorage.getItem(oceanThemeKey)
  if (Object.hasOwn(oceanThemes, theme)) oceanTheme.value = theme
} catch { /* Storage can be disabled. */ }
const stageMotion = createStageMotion({ page, readout, viewport, footer, canvas, settings, reducedMotion })
const noteList = document.querySelector('#notes')
const scaleList = document.querySelector('#scale-notes')
const scaleMode = document.querySelector('#scale-mode')
const alternateNames = document.querySelector('#alternatives')
const hold = document.querySelector('#hold')
const mute = document.querySelector('#mute')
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
let currentChord = { name: chord.textContent, shorthand: '', idle: true }
let visualChordTransition
let visualChordTimer = 0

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
  gsap.set([chordSymbol, idleScene], { clearProps: 'opacity,transform' })
}

function clearVisualChordTransition() {
  visualChordTransition?.kill()
  visualChordTransition = undefined
  visualChordPrevious.replaceChildren()
  gsap.set([visualChordLine, visualChordPrevious], { clearProps: 'opacity,filter' })
}

function renderVisualChord(name, shorthand, animate) {
  if (!animate) clearVisualChordTransition()
  if (visualChordName.textContent === name && visualChordSymbol.textContent === shorthand) return

  let incomingOpacity = 0
  let incomingFilter = 'blur(2.5px)'
  if (animate) {
    const currentOpacity = visualChordName.textContent ? Number(gsap.getProperty(visualChordLine, 'opacity')) : 0
    const previousOpacity = visualChordPrevious.childElementCount ? Number(gsap.getProperty(visualChordPrevious, 'opacity')) : 0
    visualChordTransition?.kill()
    if (currentOpacity > previousOpacity) {
      const copy = [...visualChordLine.children].map(element => {
        const clone = element.cloneNode(true)
        clone.removeAttribute('id')
        return clone
      })
      visualChordPrevious.replaceChildren(...copy)
      gsap.set(visualChordPrevious, { opacity: currentOpacity, filter: visualChordLine.style.filter || 'blur(0px)' })
    }
    if (name && visualChordPrevious.textContent === name + shorthand) {
      incomingOpacity = Number(gsap.getProperty(visualChordPrevious, 'opacity'))
      incomingFilter = visualChordPrevious.style.filter || 'blur(0px)'
      visualChordPrevious.replaceChildren()
    }
  }

  setText(visualChordName, name)
  setText(visualChordSymbol, shorthand)
  visualChordSymbol.hidden = !shorthand
  if (!animate) return
  if (!name && !visualChordPrevious.childElementCount) {
    clearVisualChordTransition()
    return
  }

  visualChordTransition = gsap.timeline({ onComplete: clearVisualChordTransition, defaults: { ease: 'sine.inOut', duration: 0.36 } })
  if (visualChordPrevious.childElementCount) visualChordTransition.to(visualChordPrevious, { opacity: 0, filter: 'blur(2.5px)' }, 0)
  if (name) visualChordTransition.fromTo(visualChordLine, { opacity: incomingOpacity, filter: incomingFilter }, {
    opacity: 1, filter: 'blur(0px)',
  }, 0)
}

function renderChord(animate) {
  if (chordFrame) cancelAnimationFrame(chordFrame)
  chordFrame = 0
  clearTimeout(visualChordTimer)
  visualChordTimer = 0
  const { name, shorthand, idle } = currentChord
  if (visualMode) {
    renderVisualChord(idle ? '' : name, idle ? '' : shorthand, animate && pauseVisual.getAttribute('aria-pressed') !== 'true')
    return
  }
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
      chordTransition.to(previous, {
        y: -26, rotationX: 27, scale: 1.09, opacity: 0, duration: 0.24, ease: 'power2.in',
      }, 0)
    }
    if (idle) {
      chordTransition.fromTo(idleScene, { y: 19, scale: 0.78 }, {
        y: 0, scale: 1, duration: 0.63, ease: 'elastic.out(1,0.65)',
      }, 0)
      return
    }
    chordSplit = SplitText.create(chord, { type: 'chars', tag: 'span', aria: 'auto' })
    chordTransition.from(chordSplit.chars, {
      yPercent: 62,
      xPercent: index => index % 2 ? 17 : -17,
      rotation: index => index % 2 ? 18 : -18,
      rotationX: -48,
      scale: 0.75,
      opacity: 0,
      duration: 0.52,
      ease: 'back.out(1.9)',
      stagger: { amount: 0.14, from: 'center' },
    }, 0.035)
    if (shorthand) {
      chordTransition.from(chordSymbol, {
        x: -14, rotation: -12, scale: 0.66, opacity: 0, duration: 0.48, ease: 'back.out(2.2)',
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
  gsap.killTweensOf([...keys.values()], '--key-flash')
  for (const key of keys.values()) key.style.removeProperty('--key-flash')
  gsap.killTweensOf([noteList, scaleList])
  gsap.set([noteList, scaleList], { clearProps: 'opacity,transform' })
  updatePageTint(false)
}

function updatePageTint(animate) {
  gsap.killTweensOf(page, '--water-base,--water-glow')
  if (visualMode || forcedColors.matches || (!animate && pageTint === 'neutral')) {
    page.style.removeProperty('--water-base')
    page.style.removeProperty('--water-glow')
    return
  }
  const palette = getComputedStyle(page)
  const color = token => (palette.getPropertyValue(token + '-' + pageTint) || palette.getPropertyValue(token)).trim()
  const colors = { '--water-base': color('--page'), '--water-glow': color('--glow') }
  if (!animate || reducedMotion.matches) {
    gsap.set(page, colors)
    return
  }
  gsap.to(page, {
    ...colors, duration: 0.65, ease: 'sine.inOut', overwrite: 'auto',
  })
}

function finishMotion() {
  stageMotion.settle()
  pauseVisual.hidden = !visualMode || reducedMotion.matches
  settleMotion()
}

reducedMotion.addEventListener('change', finishMotion)
darkTheme.addEventListener('change', () => updatePageTint(false))
forcedColors.addEventListener('change', () => updatePageTint(false))
window.addEventListener('pagehide', finishMotion)

const notes = createNotes((active, started, stopped) => {
  soundingNotes = active
  stopped.forEach(releaseNote)
  started.forEach(playNote)
  const { name, shorthand, alternatives, color } = identifyChord(active)
  if (color !== pageTint) {
    pageTint = color
    if (!visualMode) updatePageTint(true)
  }
  currentChord = { name, shorthand, idle: !active.length }
  if (reducedMotion.matches || (visualMode && pauseVisual.getAttribute('aria-pressed') === 'true')) {
    renderChord(false)
  } else if (visualMode) {
    // Keep notes from a rolled strike together before changing the label.
    if (!visualChordTimer) visualChordTimer = setTimeout(() => renderChord(true), 68)
  } else if (!chordFrame) chordFrame = requestAnimationFrame(() => renderChord(true))
  setText(alternateNames, alternatives.length ? 'Also matches ' + alternatives.join(' · ') : '')
  alternateNames.hidden = !alternatives.length
  const noteChanged = setText(noteList, active.map(note => noteName(note, true)).join(' · '))
  for (const note of stopped) setKeyPressed(note, false)
  for (const note of started) setKeyPressed(note, true)
  const guideChanged = updateScaleGuide()
  if (!visualMode && !reducedMotion.matches) {
    const text = [noteChanged && active.length && noteList, guideChanged && guidedNotes.length && scaleList].filter(Boolean)
    if (text.length) gsap.fromTo(text, { opacity: 0.35, y: 8 }, {
      opacity: 1, y: 0, duration: 0.35, stagger: 0.045, ease: 'power3.out',
      overwrite: 'auto', clearProps: 'opacity,transform',
    })
  }
  if (started.length || (guideChanged && guidedNotes.length)) {
    revealNotes(guidedNotes.length ? [...active, ...guidedNotes] : active, started.at(-1) ?? active[0])
  }
}, (source, voice, immediate) => noteVisual?.setVoice(source, voice, immediate))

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
    gsap.fromTo(key.firstElementChild, { y: 8, scale: 0.76, rotation: -8 }, {
      y: 0, scale: 1, rotation: 0, duration: 0.37, ease: 'back.out(2.7)',
      overwrite: 'auto', clearProps: 'transform',
    })
    gsap.fromTo(key, { '--key-flash': 0.29 }, {
      '--key-flash': 0, duration: 0.5, ease: 'power3.out', overwrite: 'auto',
      onComplete: () => key.style.removeProperty('--key-flash'),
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

const muteKey = 'whatchord.muted'
try {
  if (localStorage.getItem(muteKey) === 'true') {
    mute.setAttribute('aria-pressed', 'true')
    setMuted(true)
  }
} catch { /* Storage can be disabled. */ }

mute.addEventListener('click', () => {
  const muted = mute.getAttribute('aria-pressed') !== 'true'
  mute.setAttribute('aria-pressed', String(muted))
  setMuted(muted)
  try {
    localStorage.setItem(muteKey, String(muted))
  } catch { /* Keep the selection for this session. */ }
})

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

function showScene() {
  noteVisual = ribbons
  if (scene.value === 'ocean') {
    ocean ??= createOcean(
      document.querySelector('#ocean-water'), document.querySelector('#ocean-drops'),
      reducedMotion, oceanThemes[oceanTheme.value],
    )
    noteVisual = ocean
  } else if (scene.value === 'corona') {
    corona ??= createCorona(document.querySelector('#corona'), reducedMotion)
    noteVisual = corona
  } else if (scene.value === 'afterimage') {
    afterimage ??= createAfterimage(document.querySelector('#afterimage'), reducedMotion)
    noteVisual = afterimage
  }
  if (!noteVisual) {
    scene.selectedOptions[0].disabled = true
    scene.value = 'ribbons'
    noteVisual = ribbons
  }
  afterimageHelp.hidden = scene.value !== 'afterimage'
  oceanHelp.hidden = noteVisual !== ocean
  oceanThemeControl.hidden = noteVisual !== ocean
  noteVisual.pause(pauseVisual.getAttribute('aria-pressed') === 'true')
  noteVisual.show(notes.voices())
}

scene.addEventListener('change', () => {
  if (!visualMode) return
  noteVisual.hide()
  showScene()
  try {
    localStorage.setItem(sceneKey, scene.value)
  } catch { /* Keep the selection for this session. */ }
})

oceanTheme.addEventListener('change', () => {
  ocean?.setTheme(oceanThemes[oceanTheme.value])
  try {
    localStorage.setItem(oceanThemeKey, oceanTheme.value)
  } catch { /* Keep the selection for this session. */ }
})

function applyView(toVisual) {
  visualMode = toVisual
  if (toVisual) pianoScroll = viewport.scrollLeft
  page.toggleAttribute('data-visual-mode', visualMode)
  canvas.hidden = !visualMode
  viewport.hidden = visualMode
  readout.hidden = visualMode
  visualChord.hidden = !visualMode
  pianoHelp.hidden = visualMode
  visualHelp.hidden = !visualMode
  pauseVisual.hidden = !visualMode || reducedMotion.matches

  if (visualMode) {
    pointers.clear()
    notes.clear('pointer:')
    settleMotion()
    showScene()
  } else {
    oceanThemeControl.hidden = true
    clearVisualChordTransition()
    intensityKeys.clear()
    noteVisual.hide()
    notes.clear('key:')
    settleMotion()
    viewport.scrollLeft = pianoScroll
    if (soundingNotes.length) revealNotes([...soundingNotes, ...guidedNotes], soundingNotes.at(-1))
  }
}

if (noteVisual) {
  visualToggle.addEventListener('click', () => {
    const toVisual = visualToggle.getAttribute('aria-pressed') !== 'true'
    visualToggle.setAttribute('aria-pressed', String(toVisual))
    stageMotion.press(visualToggle)
    if (toVisual === visualMode) stageMotion.cancelSwap()
    else stageMotion.switchView(toVisual, () => applyView(toVisual))
  })
  pauseVisual.addEventListener('click', () => {
    const paused = pauseVisual.getAttribute('aria-pressed') !== 'true'
    pauseVisual.setAttribute('aria-pressed', String(paused))
    noteVisual.pause(paused)
    if (paused) renderChord(false)
  })
} else visualToggle.hidden = true

footer.querySelector('[popovertarget]').addEventListener('click', event => stageMotion.press(event.currentTarget))

hold.addEventListener('click', () => {
  const enabled = hold.getAttribute('aria-pressed') !== 'true'
  hold.setAttribute('aria-pressed', String(enabled))
  if (!enabled) notes.clear('hold:')
})

window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return
  if (visualMode ? settings.matches(':popover-open') : !event.composedPath().includes(keyboard)) return
  const playingOcean = visualMode && scene.value === 'ocean'
  if (playingOcean && (event.code === 'KeyZ' || event.code === 'KeyX')) {
    intensityKeys.add(event.code)
    return
  }
  if (!keyCodes.has(event.code)) return
  event.preventDefault()
  if (event.repeat) return
  wakeAudio()
  const expression = playingOcean && intensityKeys.size === 1
    ? { velocity: intensityKeys.has('KeyZ') ? 0.18 : 0.95 }
    : undefined
  notes.start('key:' + event.code, keyCodes.get(event.code), expression)
})
keyboard.addEventListener('focusout', event => {
  if (!keyboard.contains(event.relatedTarget)) notes.clear('key:')
})
settings.addEventListener('beforetoggle', event => {
  if (visualMode && event.newState === 'open') {
    intensityKeys.clear()
    notes.clear('key:')
  }
  stageMotion.panel(event.newState === 'open')
})
window.addEventListener('keyup', event => {
  intensityKeys.delete(event.code)
  const source = 'key:' + event.code
  if (notes.has(source)) notes.stop(source)
})

function releaseTransientNotes() {
  intensityKeys.clear()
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

function readMidiBeat(now) {
  for (const { tracker } of midiInputs.values()) {
    const beat = tracker.beat(now)
    if (beat !== undefined) return beat
  }
  return 0
}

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
    const portIndex = nextInput++
    const tracker = trackMidi(notes, 'midi:' + portIndex + ':', {
      port: portIndex,
      onExpression: () => noteVisual?.invalidate(),
      onSilence: prefix => noteVisual?.clearVoices(prefix),
    })
    port.onmidimessage = event => {
      if (document.hidden) return
      noteVisual?.midi?.(event.data)
      tracker.message(event.data, event.timeStamp)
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

stageMotion.intro()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const worker = new URL(import.meta.env.BASE_URL + 'sw.js', document.baseURI)
  navigator.serviceWorker.register(worker).catch(error => {
    console.warn('Offline setup failed', error)
  })
}
