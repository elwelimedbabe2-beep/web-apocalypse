export const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from, to, amount) {
  return from + (to - from) * amount;
}

/**
 * Frame-rate independent smoothing toward a target.
 * `sharpness` is the exponential rate per second: higher values react faster.
 */
export function damp(current, target, sharpness, dt) {
  return lerp(current, target, 1 - Math.exp(-sharpness * dt));
}

export function randomRange(random, min, max) {
  return min + random() * (max - min);
}

export function pickRandom(random, items) {
  return items.length ? items[Math.floor(random() * items.length)] : undefined;
}

export const Ease = Object.freeze({
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
});
