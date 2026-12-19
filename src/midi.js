const fullScale = 127

export function controlValue(channel, control, fallback = 0) {
  const coarse = channel.controls.get(control)
  const fine = control < 32 ? channel.controls.get(control + 32) : undefined
  if (coarse === undefined && fine === undefined) return fallback
  return fine === undefined ? coarse / fullScale : (128 * (coarse ?? Math.round(fallback * fullScale)) + fine) / 16383
}

function createChannel(index, port) {
  return {
    index, port, controls: new Map(), active: new Map(),
    pressure: 0, bend: 0, bendRange: null, bendCents: 0,
    program: 0, bank: 0, parameter: null, rpnHigh: 127, rpnLow: 127, master: null,
    color: [0, 0, 0],
  }
}

function damper(channel) {
  return Math.max(controlValue(channel, 64), controlValue(channel, 69))
}

function isSustained(channel, voice) {
  return voice.sostenuto || damper(channel) >= 0.5 || (channel.master && damper(channel.master) >= 0.5)
}

// Controllers without a dedicated visual role still influence color, width, or texture.
const mappedControls = new Set([
  0, 1, 2, 4, 6, 7, 8, 10, 11, 32, 33, 34, 36, 38, 39, 40, 42, 43,
  64, 66, 67, 69, 71, 72, 73, 74, 76, 77, 91, 93, 96, 97, 98, 99, 100, 101,
])

export function trackMidi(notes, prefix, { port = 0, onExpression = () => {}, onSilence = () => {} } = {}) {
  let channels = Array.from({ length: 16 }, (_, index) => createChannel(index, port))
  let lastClock = -Infinity
  let clockInterval = 0
  let clockTick = -1
  let clockRunning = true
  let lowerZone = 0
  let upperZone = 0

  const source = (state, note) => prefix + state.index + ':' + note

  function release(state, note, immediate = false) {
    const voice = state.active.get(note)
    voice.damper = Math.max(damper(state), state.master ? damper(state.master) : 0)
    state.active.delete(note)
    notes.stop(source(state, note), immediate)
  }

  function releaseDamped(state) {
    for (const [note, voice] of state.active) {
      if (!voice.held && !isSustained(state, voice)) release(state, note)
    }
  }

  function affectedChannels(state) {
    return [state, ...channels.filter(channel => channel.master === state)]
  }

  function resetControls(state) {
    for (const [control] of state.controls) {
      if (![0, 7, 8, 10, 32, 39, 40, 42].includes(control)) state.controls.delete(control)
    }
    state.pressure = state.bend = 0
    state.parameter = null
    state.rpnHigh = state.rpnLow = 127
    state.color.fill(0)
    for (const channel of affectedChannels(state)) {
      for (const voice of channel.active.values()) {
        voice.sostenuto &= ~(1 << state.index)
        if (channel === state) voice.pressure = 0
      }
      releaseDamped(channel)
    }
  }

  function setMpeZone(index, size) {
    const members = Math.min(size, 15)
    if (index === 0) {
      lowerZone = members
      if (members) upperZone = Math.max(0, Math.min(upperZone, 14 - members))
    } else if (index === 15) {
      upperZone = members
      if (members) lowerZone = Math.max(0, Math.min(lowerZone, 14 - members))
    } else return

    for (const channel of channels) {
      const previous = channel.master
      channel.master = null
      if (channel.index > 0 && channel.index <= lowerZone) channel.master = channels[0]
      if (channel.index < 15 && channel.index >= 15 - upperZone) channel.master = channels[15]
      if (previous && previous !== channel.master) {
        for (const voice of channel.active.values()) voice.sostenuto &= ~(1 << previous.index)
      }
      releaseDamped(channel)
    }
  }

  function setParameter(state, control, value) {
    if (control === 101 || control === 100) {
      state.parameter = 'registered'
      if (control === 101) state.rpnHigh = value
      else state.rpnLow = value
      return
    }
    if (control === 99 || control === 98) {
      state.parameter = 'nonregistered'
      return
    }
    if (state.parameter === 'registered' && state.rpnHigh === 0 && state.rpnLow === 0) {
      if (control === 6) state.bendRange = value
      else if (control === 38) state.bendCents = Math.min(value, 99) / 100
      else state.bendRange = Math.max(0, Math.min(127, (state.bendRange ?? 2) + (control === 96 ? 1 : -1)))
    }
    if (control === 6 && state.parameter === 'registered' && state.rpnHigh === 0 && state.rpnLow === 6) {
      setMpeZone(state.index, value)
    }
  }

  function setControl(state, control, value) {
    if (control >= 120) {
      if (control === 120) {
        state.active.clear()
        const channelPrefix = prefix + state.index + ':'
        notes.clear(channelPrefix, true)
        onSilence(channelPrefix)
      } else if (control === 121) resetControls(state)
      else if (control >= 123) {
        for (const voice of state.active.values()) voice.held = false
        releaseDamped(state)
      }
      return
    }

    const previous = state.controls.get(control) ?? 0
    state.controls.set(control, value)
    if ([6, 38, 96, 97, 98, 99, 100, 101].includes(control)) setParameter(state, control, value)
    if (control === 66 && (value >= 64) !== (previous >= 64)) {
      for (const channel of affectedChannels(state)) {
        for (const voice of channel.active.values()) {
          if (value < 64) voice.sostenuto &= ~(1 << state.index)
          else if (voice.held) voice.sostenuto |= 1 << state.index
        }
        releaseDamped(channel)
      }
    }
    if (control === 64 || control === 69) {
      for (const channel of affectedChannels(state)) releaseDamped(channel)
    }
    if (!mappedControls.has(control)) {
      state.color[control % 3] += (value - previous) / fullScale
    }
    if (state.parameter === 'nonregistered' && (control === 6 || control === 38)) {
      state.color[2] += (value - previous) / fullScale
    }
  }

  function clear() {
    channels = Array.from({ length: 16 }, (_, index) => createChannel(index, port))
    lastClock = -Infinity
    clockInterval = 0
    clockTick = -1
    clockRunning = true
    lowerZone = upperZone = 0
    notes.clear(prefix, true)
    onSilence(prefix)
    onExpression()
  }

  return {
    message([status, number, value], time = performance.now()) {
      if (status >= 0xf0) {
        if (status === 0xf8 && clockRunning) {
          const interval = time - lastClock
          if (interval >= 2 && interval < 180) clockInterval = clockInterval ? 0.8 * clockInterval + 0.2 * interval : interval
          else clockInterval = 0
          lastClock = time
          clockTick = (clockTick + 1) % 24
        } else if (status === 0xfa || status === 0xfb || status === 0xfc) {
          clockRunning = status !== 0xfc
          lastClock = -Infinity
          if (status === 0xfa) clockTick = -1
        } else if (status === 0xf2) clockTick = ((number | (value << 7)) * 6 + 23) % 24
        else if (status === 0xff) clear()
        return
      }

      const state = channels[status & 0x0f]
      const command = status & 0xf0
      const voice = state.active.get(number)
      if (command === 0x90 && value > 0) {
        const expression = {
          channel: state, velocity: value / fullScale, releaseVelocity: 0,
          pressure: 0, held: true, sostenuto: voice?.sostenuto ?? 0, damper: 0,
        }
        state.active.set(number, expression)
        notes.start(source(state, number), number, expression)
      } else if (command === 0x80 || command === 0x90) {
        if (!voice?.held) return
        voice.held = false
        voice.releaseVelocity = (value ?? 0) / fullScale
        if (!isSustained(state, voice)) release(state, number)
      } else if (command === 0xa0) {
        if (!voice) return
        voice.pressure = value / fullScale
      } else if (command === 0xb0) setControl(state, number, value)
      else if (command === 0xc0) {
        state.program = number
        state.bank = (state.controls.get(0) ?? 0) * 128 + (state.controls.get(32) ?? 0)
      } else if (command === 0xd0) state.pressure = number / fullScale
      else if (command === 0xe0) {
        const bend = (number | (value << 7)) - 8192
        state.bend = bend / (bend > 0 ? 8191 : 8192)
      }
      onExpression()
    },
    beat(now) {
      const elapsed = now - lastClock
      if (!clockRunning || !clockInterval || elapsed > 6 * clockInterval) return undefined
      const phase = (clockTick + elapsed / clockInterval) / 24 % 1
      return Math.exp(-6 * phase)
    },
    clear,
  }
}
