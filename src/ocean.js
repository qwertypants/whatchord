import { createOceanState, createWater } from './ocean-state.js'
import { createSurface } from './ocean-gl.js'
import { paintOcean } from './ocean-paint.js'

export function createOcean(canvas, overlay, reducedMotion, initialTheme) {
  const ctx = overlay.getContext('2d')
  if (!ctx) return null
  let state, water, surface
  let theme = initialTheme
  let frame = 0
  let last = 0
  let elapsed = 0
  let paused = false
  let width = 0
  let height = 0
  let quality = 1
  let slow = 0
  let smooth = 0
  const still = () => paused || reducedMotion.matches

  function sizeSurface() {
    const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(1800000 / (width * height))) * quality
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
  }

  function resize() {
    if (!state) return
    const w = overlay.clientWidth
    const h = overlay.clientHeight
    if (!w || !h || (w === width && h === height)) return
    width = w
    height = h
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (w * h)))
    overlay.width = Math.round(w * ratio)
    overlay.height = Math.round(h * ratio)
    ctx.setTransform(overlay.width / w, 0, 0, overlay.height / h, 0, 0)
    water = createWater(width / height)
    if (surface) sizeSurface()
    schedule()
  }

  function adapt(ms) {
    slow = ms > 25 ? slow + 1 : Math.max(0, slow - 1)
    smooth = ms < 19 ? smooth + 1 : 0
    if (slow >= 10 && quality > 0.5) quality -= 0.125
    else if (smooth >= 180 && quality < 1) quality += 0.125
    else return
    slow = smooth = 0
    if (surface) sizeSurface()
  }

  function tick(now) {
    frame = 0
    if (!state || !water || document.hidden) return
    const frozen = still()
    const ms = last ? now - last : 0
    if (!frozen && last && ms < 15 && !state.drops.some(drop => drop.fresh)) {
      schedule()
      return
    }
    if (ms > 0 && !frozen) adapt(ms)
    last = now
    const dt = Math.min(ms / 1000, 0.075)
    state.advance(dt, frozen)
    if (!frozen && surface) {
      elapsed += dt
      while (elapsed >= 1 / 90) {
        water.step()
        elapsed -= 1 / 90
      }
    }
    for (const drop of state.drops) {
      if (drop.fresh && surface) water.disturb(drop)
      drop.fresh = false
    }
    surface?.draw(state, water)
    paintOcean(ctx, width, height, state, !surface, (quality - 0.5) * 2)
    if (!frozen) schedule()
  }

  function schedule() {
    if (state && !frame && !document.hidden) frame = requestAnimationFrame(tick)
  }

  function resetMotion() {
    cancelAnimationFrame(frame)
    frame = last = elapsed = 0
    if (state) {
      if (document.hidden || still()) state.advance(0, true)
      schedule()
    }
  }

  function initSurface() {
    try {
      surface = createSurface(canvas)
    } catch (error) {
      console.warn('Using 2D Ocean', error)
      surface = null
    }
    canvas.hidden = !surface
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    surface = null
    canvas.hidden = true
    schedule()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    if (!state) return
    initSurface()
    if (surface) sizeSurface()
    schedule()
  })
  const observer = new ResizeObserver(resize)
  document.addEventListener('visibilitychange', resetMotion)
  reducedMotion.addEventListener('change', resetMotion)

  return {
    show(active) {
      state = createOceanState()
      state.setTheme(theme)
      for (const [id, sound] of active) state.setVoice(id, sound, false, true)
      overlay.hidden = false
      initSurface()
      resize()
      observer.observe(overlay)
    },
    hide() {
      state = water = null
      resetMotion()
      observer.disconnect()
      surface?.dispose()
      surface = null
      overlay.hidden = canvas.hidden = true
      canvas.width = overlay.width = 1
      width = height = slow = smooth = 0
    },
    setVoice(id, sound, immediate) {
      state?.setVoice(id, sound, immediate, still())
      schedule()
    },
    clearVoices(prefix) {
      state?.clearVoices(prefix)
      schedule()
    },
    setTheme(nextTheme) {
      theme = nextTheme
      state?.setTheme(theme)
      schedule()
    },
    invalidate: schedule,
    pause(value) {
      paused = value
      resetMotion()
    },
  }
}
