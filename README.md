# WhatChord

WhatChord is a browser-based piano chord identifier. Play a chord to see its name, symbol, and notes. Use the scale guide to explore major and natural minor scales.

[Open WhatChord](https://qwertypants.github.io/whatchord/)

## Play

- **On-screen piano.** Press the piano keys. To build a chord one note at a time, open **Settings** and turn on **Hold notes**.
- **Computer keyboard.** Focus a piano key and play using the letter shortcuts shown on the keys. Press Space or Enter on a focused key to toggle its note.
- **MIDI controller.** In a browser that supports Web MIDI, plug in your controller, choose **Settings** → **Connect MIDI**, and grant access.

## Visual mode and motion

Use the wave button to enter Visual mode. Open **Settings → Scene** to choose a visualization. WhatChord starts with Ribbons and remembers your choice on this device when local storage is available.

- **Ribbons** sends waves through a mesh. Stronger attacks throw more sparks, and chords draw arcs between their pitches.
- **Ocean** turns every strike into a drop. MIDI velocity shapes each one, from a small, low rebound to a tall jet with a stretched bead and spray. On a computer keyboard, hold **Z** for soft drops or **X** for strong ones. Playing without either key gives a medium drop. Chords shift the colors and currents across the water. Hold the sustain pedal to keep older notes glowing beneath the new ones. A simpler 2D scene is available automatically if WebGL 2 is unavailable.
- **Afterimage** carries a slow current through a sheet of light, even in silence. Teal, violet, and coral move with the current. Each note raises a fold in its own color and leaves a fading trace of that color on release. Low notes make broad folds on the left and high notes make finer folds on the right. Hold **D** and **G**, then play **K** and move down to **J**. The E and G folds hold their shape while the released C leaves an amber trace beside B.

Close Settings and play a MIDI controller or the computer keys **A W S E D F T G Y H U J K**. Try holding **A, D and G** for C major. **Settings → Pause visual motion** freezes the drift and trails while keeping the colors responsive. The wave button returns to the piano.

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
