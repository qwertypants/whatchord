export function createNotes(onChange) {
  const sources = new Map()

  function update(next) {
    const before = new Set(sources.values())
    next()
    const after = new Set(sources.values())
    onChange(
      [...after].sort((a, b) => a - b),
      [...after].filter(note => !before.has(note)),
      [...before].filter(note => !after.has(note)),
    )
  }

  return {
    has: source => sources.has(source),
    start: (source, note) => update(() => sources.set(source, note)),
    stop: source => update(() => sources.delete(source)),
    clear: prefix => update(() => {
      for (const source of sources.keys()) {
        if (source.startsWith(prefix)) sources.delete(source)
      }
    }),
  }
}
