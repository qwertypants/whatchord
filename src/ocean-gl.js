import fragment from './ocean.frag?raw'
import vertex from './ocean.vert?raw'
import { beadRadius, jetProfile, profileLength, splashPhase, splashSize } from './ocean-jet.js'

export function createSurface(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: false })
  if (!gl || gl.isContextLost()) return null
  const program = gl.createProgram()
  const textures = []
  function dispose() {
    for (const texture of textures) gl.deleteTexture(texture)
    gl.useProgram(null)
    gl.deleteProgram(program)
  }
  function attach(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
    return shader
  }
  const vs = attach(gl.VERTEX_SHADER, vertex)
  const fs = attach(gl.FRAGMENT_SHADER, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Ocean shader unavailable', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs))
    dispose()
    return null
  }
  gl.useProgram(program)

  function texture(unit, name, wrap) {
    const tex = gl.createTexture()
    textures.push(tex)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.uniform1i(gl.getUniformLocation(program, name), unit)
  }
  texture(1, 'grain', gl.REPEAT)
  const noise = Uint8Array.from({ length: 128 * 128 * 2 }, () => Math.random() * 256)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 128, 128, 0, gl.RG, gl.UNSIGNED_BYTE, noise)
  texture(0, 'waves', gl.CLAMP_TO_EDGE)
  const names = ['aspect', 'time', 'hue', 'swell', 'light', 'flow', 'pools', 'poolColors',
    'part', 'profile', 'placement', 'shape', 'bead', 'tint', 'waterColors', 'currentHueRange']
  const uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]))
  const pools = new Float32Array(30)
  const poolColors = new Float32Array(pools.length)
  const profile = new Float32Array(profileLength)
  function drawJets(drops) {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const size = splashSize(width, height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    for (const drop of drops) {
      const progress = splashPhase(drop)
      if (progress < 0.095 || progress >= 0.97) continue
      const jet = jetProfile(progress, drop.force, profile)
      const radius = beadRadius(drop.force, size * drop.size)
      gl.uniform4f(uniforms.placement, drop.x, drop.y, radius / width, radius / height)
      gl.uniform4f(uniforms.shape, drop.seed, progress, jet.lift, jet.skirt)
      gl.uniform3fv(uniforms.tint, drop.color)
      if (jet.lift > 0) {
        gl.uniform4fv(uniforms.profile, profile)
        gl.uniform1i(uniforms.part, 1)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 66, 96)
      }
      if (jet.bead > 0) {
        gl.uniform4f(uniforms.bead, jet.bead, jet.center, jet.stretch, jet.taper)
        gl.uniform1i(uniforms.part, 2)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 66, 40)
      }
    }
    gl.disable(gl.BLEND)
  }
  let grid, theme
  function draw(state, water) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    if (grid !== water) {
      grid = water
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, grid.width, grid.height, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.width, grid.height, gl.RED, gl.UNSIGNED_BYTE, grid.pack())
    gl.uniform1f(uniforms.aspect, canvas.width / canvas.height)
    gl.uniform1f(uniforms.time, state.time)
    gl.uniform1f(uniforms.hue, (state.hue % 360) / 360)
    gl.uniform1f(uniforms.swell, state.swell)
    gl.uniform1f(uniforms.light, state.light)
    gl.uniform1f(uniforms.flow, state.flow)
    if (theme !== state.theme) {
      theme = state.theme
      gl.uniform3fv(uniforms.waterColors, theme.water)
      gl.uniform2f(uniforms.currentHueRange, theme.ambient[0] / 360, theme.ambient[1] / 360)
    }
    pools.fill(0)
    for (let i = state.drops.length - 1, k = 0; i >= 0 && k < pools.length; i--, k += 3) {
      const drop = state.drops[i]
      pools[k] = drop.x
      pools[k + 1] = drop.y
      pools[k + 2] = drop.strength
      poolColors.set(drop.color, k)
    }
    gl.uniform3fv(uniforms.pools, pools)
    gl.uniform3fv(uniforms.poolColors, poolColors)
    gl.uniform1i(uniforms.part, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (state.drops.length) drawJets(state.drops)
  }
  return { draw, dispose }
}
