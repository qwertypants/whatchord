# WhatChord

WhatChord is a browser-based piano chord identifier. Play a chord to see its name, symbol, and notes. Use the scale guide to explore major and natural minor scales.

[Open WhatChord](https://qwertypants.github.io/whatchord/)

## Play

- **On-screen piano.** Press the piano keys. To build a chord one note at a time, open **Settings** and turn on **Hold notes**.
- **Computer keyboard.** Focus a piano key and play using the letter shortcuts shown on the keys. Press Space or Enter on a focused key to toggle its note.
- **MIDI controller.** In a browser that supports Web MIDI, plug in your controller, choose **Settings** → **Connect MIDI**, and grant access.

## Visual mode and motion

Use the wave button to switch between the piano and the full-window mesh. Notes send waves through the mesh, stronger attacks throw more sparks, and chords draw arcs between their pitches. In Visual mode, **Settings** → **Pause visual motion** freezes the drift and trails while keeping the colors responsive to what you play.

GSAP coordinates the entrances and exits for both views, the settings panel, and note feedback. The app follows the system reduced-motion preference.

## Screenshots

**Desktop** · C major with the scale guide

<img src="docs/screenshots/desktop.png" alt="WhatChord in light mode showing C major, its chord tones, and the major scale guide on the piano" width="800">

**Mobile** · Piano in dark mode

<img src="docs/screenshots/mobile.png" alt="WhatChord in dark mode on a phone, showing the Play a chord prompt above the piano" width="320">

## Run locally

```sh
npm ci
npm run dev
```

Run `npm test` for the test suite or `npm run build` to build the site into `dist/`.
