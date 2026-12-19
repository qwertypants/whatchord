// A meridian of the rebounding water, from its rounded top out to the pool.
// Distances are in units of the detached bead's radius. A fine sampling near
// the neck keeps the pinch continuous, even at a slow playback speed.
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const rings = 48
export const profileLength = (rings + 1) * 4

export function splashPhase(drop) {
  return drop.age / (0.48 + 0.32 * drop.force)
}

export function beadRadius(force, scale) {
  return scale * (0.009 + 0.0095 * force)
}

export function jetProfile(progress, force, profile) {
  const rise = smooth((progress - 0.095) / 0.31)
  const fall = smooth((progress - 0.415) / 0.39)
  const lift = rise * (1 - fall)
  const pinch = smooth((progress - 0.30) / 0.123)
  const recoil = smooth((progress - 0.423) / 0.10)
  const peak = 3.2 + 5 * force
  const height = peak * lift
  const neck = (0.62 - (0.32 + 0.2 * force) * pinch + (0.35 + 0.2 * force) * recoil + 0.29 * fall) * (1 + 0.35 * (1 - rise))
  const cap = Math.min(height * 0.46, neck)
  const foot = 2.65 + 1.5 * fall
  const skirt = 6.6 + 2 * fall
  const bulge = 0.07 * Math.sin(progress * 21) * lift
  const ring = 0.33 * Math.sin(Math.PI * fall)
  let i = 0
  function point(radius, z) {
    profile[i] = radius
    profile[i + 1] = z
    i += 4
  }
  for (let j = 0; j <= 8; j++) {
    const angle = j * Math.PI / 16
    point(neck * Math.sin(angle), height - cap * (1 - Math.cos(angle)))
  }
  // The shaft stays narrow while the lower water rolls away from it.
  for (let j = 1; j <= 40; j++) {
    const t = j / 40
    const r = neck + (skirt - neck) * t ** 3.5
    const shaft = 0.88 - 0.32 * force + 0.41 * fall + 0.18 * (1 - rise)
    const waist = lift * (0.09 + bulge) * Math.sin(Math.PI * t) * Math.sin(13 * t - progress * 24)
    const z = (height - cap) * (1 - t) ** 2 * (1 + 1.05 * t)
    const shoulder = Math.exp(-(((r - foot) / 0.93) ** 2))
    point(r + (shaft - neck) * smooth(t / 0.36) * (1 - t) + waist, z + ring * shoulder)
  }
  // An outward meridian normal is perpendicular to the local tangent.
  for (let j = 0; j <= rings; j++) {
    const a = Math.max(0, j - 1) * 4
    const b = Math.min(rings, j + 1) * 4
    const dr = profile[b] - profile[a]
    const dz = profile[b + 1] - profile[a + 1]
    const length = Math.hypot(dr, dz) || 1
    profile[j * 4 + 2] = j === 0 ? 0 : -dz / length
    profile[j * 4 + 3] = j === 0 ? 1 : dr / length
  }

  // The tip swells, pinches off and follows a ballistic arc back to the pool.
  const flight = Math.max(0, (progress - 0.423) / 0.51)
  const bead = smooth((progress - 0.20) / 0.205)
  // A strong strike stretches the bead at separation. Surface tension then
  // pulls it back through round, with a damped wobble as it falls.
  const extension = 1.05 * force - 0.43
  const stretch = 1 + extension * Math.cos(flight * 10) * Math.exp(-2.8 * flight)
  const taper = 0.34 * force ** 2 * (1 - smooth(flight / 0.46))
  const release = 0.96 * (1 + extension)
  const center = flight > 0
    ? (peak + release) * (1 - flight) * (1 + (1.55 + 0.65 * force) * flight)
    : height + bead * (0.15 + (release - 0.15) * pinch)
  return { lift, skirt, bead, center, flight, stretch, taper }
}

export function splashSize(width, height) {
  return Math.min(930, height, width * 0.94)
}
