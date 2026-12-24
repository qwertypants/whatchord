# Corona

Run these commands from this directory with Blood 0.0.21 and wasm-ld on PATH.

```sh
blood build --release --emit cdylib --target wasm32-unknown-unknown -o ../src/corona.wasm
cd ..
npm test
npm run build
```

The checked-in WebAssembly module lets the ordinary Vite build run without Blood.
The host passes up to 512 voices in the first 4096 doubles, eight per voice
(pitch, velocity, start time, release time or -1, bend, pressure, modulation,
channel). Blood replaces the two timestamps with age and release progress and
writes drawing commands after the input region. The host reads the release
progress to retire finished voices. Slots 4096–4103 contain smoothed energy,
bass, palette angles, camera scale, rotation, harmonic expansion and trail
persistence. Commands occupy the rest of a 480000-double allocation. Each
command has a point count, hue, lightness, opacity and size, followed by
coordinate pairs. Counts 0, -1 and -2 use one pair for a glow, shadow or ring.

The dust export renders up to 600 orbital streams of 256 particles to a separate
RGBA buffer capped at 1048576 pixels. The browser composites that layer behind
the vector disk and jets. Particle density and curve tessellation adapt to frame
time. The main canvas supports up to 3840 × 2160 pixels at 16:9.
