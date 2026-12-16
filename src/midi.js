export function trackMidi(notes, prefix) {
  const channels = Array.from({ length: 16 }, () => ({
    held: new Set(),
    sustained: new Set(),
    pedal: false,
  }))

  return {
    message([status, number, value]) {
      const command = status & 0xf0
      const channel = status & 0x0f
      const state = channels[channel]
      const source = prefix + channel + ':' + number

      if (command === 0x90 && value > 0) {
        state.held.add(number)
        state.sustained.delete(number)
        notes.start(source, number)
      } else if (command === 0x80 || command === 0x90) {
        if (!state.held.delete(number)) return
        if (state.pedal) state.sustained.add(number)
        else notes.stop(source)
      } else if (command === 0xb0 && number === 64) {
        state.pedal = value >= 64
        if (!state.pedal) {
          for (const note of state.sustained) notes.stop(prefix + channel + ':' + note)
          state.sustained.clear()
        }
      }
    },
    clear() {
      for (const state of channels) {
        state.held.clear()
        state.sustained.clear()
        state.pedal = false
      }
      notes.clear(prefix)
    },
  }
}
