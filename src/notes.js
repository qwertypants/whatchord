export function createNotes(onChange, onVoice = () => {}) {
  const sources = new Map()
  const pitches = () => new Set(Array.from(sources.values(), voice => voice.note))

  function update(next) {
    const before = pitches()
    next()
    const after = pitches()
    onChange(
      [...after].sort((a, b) => a - b),
      [...after].filter(note => !before.has(note)),
      [...before].filter(note => !after.has(note)),
    )
  }

  function remove(source, immediate) {
    if (sources.delete(source)) onVoice(source, null, immediate)
  }

  return {
    has: source => sources.has(source),
    voices: () => sources.entries(),
    start: (source, note, expression) => update(() => {
      const voice = { note, expression }
      sources.set(source, voice)
      onVoice(source, voice)
    }),
    stop: (source, immediate = false) => update(() => remove(source, immediate)),
    clear: (prefix, immediate = false) => update(() => {
      for (const source of sources.keys()) {
        if (source.startsWith(prefix)) remove(source, immediate)
      }
    }),
  }
}
