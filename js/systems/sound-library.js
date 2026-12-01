/**
 * Every sound effect as a small synthesis recipe: no audio files are needed.
 *   tone:  { wave, from, to, time, gain, at }  an oscillator with a pitch glide
 *   noise: { noise: true, filter, from, to, time, gain, at }  filtered noise
 * `from`/`to` are frequencies in Hz; `at` delays a layer in seconds.
 * `gap` is the minimum time between two plays of the same sound.
 */
const notes = (wave, frequencies, step, time, gain) => frequencies.map(
  (frequency, index) => ({ wave, from: frequency, to: frequency, time, gain, at: index * step }),
);

export const SOUNDS = Object.freeze({
  click: { gap: 0.04, layers: [{ wave: 'sine', from: 620, to: 880, time: 0.06, gain: 0.22 }] },
  launch: { gap: 0.1, layers: [{ wave: 'triangle', from: 260, to: 720, time: 0.16, gain: 0.3 }] },
  paddle: { gap: 0.04, layers: [{ wave: 'square', from: 250, to: 360, time: 0.07, gain: 0.16 }] },
  wall: { gap: 0.05, layers: [{ wave: 'sine', from: 210, to: 180, time: 0.05, gain: 0.2 }] },
  hit: { gap: 0.04, layers: [{ wave: 'triangle', from: 430, to: 360, time: 0.08, gain: 0.3 }] },
  destroy: {
    gap: 0.045,
    layers: [
      { wave: 'triangle', from: 520, to: 940, time: 0.11, gain: 0.26 },
      { noise: true, filter: 'highpass', from: 2400, to: 2400, time: 0.06, gain: 0.1 },
    ],
  },
  special: {
    gap: 0.12,
    layers: [{ wave: 'sawtooth', from: 330, to: 660, time: 0.18, gain: 0.16 }, ...notes('sine', [990, 1320], 0.05, 0.1, 0.14)],
  },
  shield: { gap: 0.08, layers: [{ wave: 'square', from: 190, to: 90, time: 0.16, gain: 0.2 }, { wave: 'sine', from: 760, to: 380, time: 0.14, gain: 0.18 }] },
  explosion: {
    gap: 0.09,
    layers: [
      { noise: true, filter: 'lowpass', from: 1500, to: 90, time: 0.5, gain: 0.55 },
      { wave: 'sine', from: 130, to: 36, time: 0.42, gain: 0.5 },
    ],
  },
  electric: {
    gap: 0.1,
    layers: [
      { noise: true, filter: 'bandpass', from: 4200, to: 1400, time: 0.2, gain: 0.32 },
      { wave: 'square', from: 1500, to: 180, time: 0.16, gain: 0.1 },
    ],
  },
  virus: { gap: 0.2, layers: [{ wave: 'sawtooth', from: 150, to: 92, time: 0.35, gain: 0.18 }, { wave: 'sawtooth', from: 159, to: 97, time: 0.35, gain: 0.14 }] },
  regen: { gap: 0.2, layers: notes('sine', [523, 784, 1047], 0.06, 0.22, 0.14) },
  powerup: { gap: 0.1, layers: notes('triangle', [523, 659, 784, 1047], 0.055, 0.14, 0.26) },
  hazard: { gap: 0.1, layers: [{ wave: 'sawtooth', from: 420, to: 70, time: 0.45, gain: 0.28 }] },
  laser: { gap: 0.12, layers: [{ wave: 'square', from: 1100, to: 320, time: 0.07, gain: 0.07 }] },
  energy: { gap: 0.5, layers: notes('sine', [660, 990, 1320], 0.08, 0.18, 0.2) },
  purge: {
    gap: 0.5,
    layers: [
      { wave: 'sawtooth', from: 90, to: 1200, time: 0.6, gain: 0.22 },
      { noise: true, filter: 'bandpass', from: 300, to: 5000, time: 0.65, gain: 0.3 },
    ],
  },
  lifeLost: { gap: 0.3, layers: [{ wave: 'sine', from: 360, to: 100, time: 0.5, gain: 0.42 }, { wave: 'triangle', from: 180, to: 60, time: 0.5, gain: 0.25 }] },
  levelComplete: { gap: 1, layers: [...notes('triangle', [523, 659, 784, 1047], 0.13, 0.28, 0.3), { wave: 'triangle', from: 1319, to: 1319, time: 0.6, gain: 0.24, at: 0.54 }] },
  gameOver: { gap: 1, layers: [...notes('sawtooth', [392, 330, 262], 0.24, 0.32, 0.18), { wave: 'sawtooth', from: 196, to: 98, time: 0.9, gain: 0.22, at: 0.72 }] },
});

/** Which sound answers which game event. */
export const EVENT_SOUNDS = Object.freeze({
  'ball:launch': 'launch',
  'ball:paddle': 'paddle',
  'ball:wall': 'wall',
  'brick:hit': 'hit',
  'brick:destroyed': 'destroy',
  'shield:hit': 'shield',
  'shield:down': 'special',
  'shield:up': 'shield',
  explosion: 'explosion',
  electric: 'electric',
  'virus:infect': 'virus',
  'virus:born': 'virus',
  regen: 'regen',
  'shield:save': 'shield',
  'laser:fire': 'laser',
  'energy:full': 'energy',
  purge: 'purge',
  'life:lost': 'lifeLost',
  'level:completed': 'levelComplete',
  'game:over': 'gameOver',
});
