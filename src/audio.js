let context
let output
let masterGain
let muted = false
const voices = new Map()

export async function enableAudio() {
  if (!context) {
    context = new AudioContext()
    output = context.createDynamicsCompressor()
    masterGain = context.createGain()
    masterGain.gain.value = muted ? 0 : 1
    output.connect(masterGain).connect(context.destination)
  }
  if (context.state !== 'running') await context.resume()
}

export function setMuted(value) {
  muted = value
  if (!masterGain) return
  const time = context.currentTime
  masterGain.gain.cancelAndHoldAtTime(time)
  masterGain.gain.linearRampToValueAtTime(muted ? 0 : 1, time + 0.01)
}

export function playNote(note) {
  if (!context) return
  const time = context.currentTime
  const frequency = 440 * 2 ** ((note - 69) / 12)
  const envelope = context.createGain()
  envelope.gain.setValueAtTime(0, time)
  envelope.gain.linearRampToValueAtTime(0.12, time + 0.012)
  envelope.gain.exponentialRampToValueAtTime(0.027, time + 0.45)
  envelope.gain.exponentialRampToValueAtTime(0.002, time + 4)
  envelope.connect(output)

  const oscillators = [1, 2, 3].map((harmonic, index) => {
    const oscillator = context.createOscillator()
    const level = context.createGain()
    oscillator.frequency.value = frequency * harmonic
    level.gain.value = [0.8, 0.14, 0.06][index]
    oscillator.connect(level).connect(envelope)
    oscillator.start(time)
    return oscillator
  })
  oscillators[0].onended = () => envelope.disconnect()
  voices.set(note, { oscillators, envelope })
}

export function releaseNote(note) {
  const voice = voices.get(note)
  if (!voice) return
  voices.delete(note)
  const time = context.currentTime
  voice.envelope.gain.cancelAndHoldAtTime(time)
  voice.envelope.gain.linearRampToValueAtTime(0, time + 0.12)
  for (const oscillator of voice.oscillators) oscillator.stop(time + 0.13)
}
