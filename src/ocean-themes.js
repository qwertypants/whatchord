// Water RGB rows: deep water, lit water, shadows, and reflected light.
export const oceanThemes = {
  original: {
    name: 'Original',
    ambient: [0, 0],
    noteRotation: 0,
    background: '#020b24',
    water: [
      0.008, 0.046, 0.185,
      0.012, 0.55, 0.61,
      0.003, 0.011, 0.047,
      0.12, 0.64, 0.97,
    ],
  },
  kelp: {
    name: 'Kelp Forest',
    ambient: [125, 38],
    noteRotation: 240,
    background: '#041a11',
    water: [
      0.009, 0.09, 0.047,
      0.22, 0.48, 0.16,
      0.006, 0.026, 0.013,
      0.58, 0.79, 0.31,
    ],
  },
  violet: {
    name: 'Violet Tide',
    ambient: [273, 36],
    noteRotation: 65,
    background: '#120927',
    water: [
      0.032, 0.019, 0.16,
      0.36, 0.12, 0.6,
      0.023, 0.008, 0.05,
      0.66, 0.4, 0.96,
    ],
  },
  sunset: {
    name: 'Sunset',
    ambient: [18, 27],
    noteRotation: 195,
    background: '#250e16',
    water: [
      0.13, 0.025, 0.052,
      0.64, 0.23, 0.06,
      0.05, 0.01, 0.023,
      0.93, 0.56, 0.23,
    ],
  },
  glacier: {
    name: 'Glacier',
    ambient: [192, 17],
    noteRotation: 120,
    background: '#061c26',
    water: [
      0.018, 0.092, 0.137,
      0.22, 0.62, 0.75,
      0.009, 0.029, 0.044,
      0.62, 0.88, 0.99,
    ],
  },
  rose: {
    name: 'Rose Quartz',
    ambient: [330, 17],
    noteRotation: 145,
    background: '#230918',
    water: [
      0.10, 0.015, 0.052,
      0.63, 0.12, 0.34,
      0.042, 0.005, 0.024,
      0.97, 0.46, 0.68,
    ],
  },
}

export function currentHue(theme, hue) {
  const [center, range] = theme.ambient
  return range ? center + range * Math.sin(hue * Math.PI / 180) : hue
}
