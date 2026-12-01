/**
 * Central tuning values. Gameplay code reads numbers from here so balancing
 * never requires hunting through the engine. Distances are logical world units
 * and times are seconds; neither depends on the size of the screen.
 */
export const APP_VERSION = '1.0.0';

export const STORAGE_KEYS = Object.freeze({
  preferences: 'webapocalypse.preferences.v1',
  bestScore: 'webapocalypse.bestScore.v1',
});

export const WORLD = Object.freeze({ width: 720, height: 960 });

/** Brick grid: 8 columns centred in the world. */
export const GRID = Object.freeze({
  columns: 8,
  left: 16,
  top: 84,
  cellWidth: 79,
  cellHeight: 38,
  gap: 8,
});

export const PADDLE = Object.freeze({
  width: 128,
  height: 18,
  y: 892,
  keyboardSpeed: 860,
  maxSpeed: 2600,
  /** How quickly the paddle closes the distance to the pointer. */
  followSharpness: 32,
  keyboardSharpness: 24,
  resizeSharpness: 10,
  /** Largest bounce angle from vertical, at the very edge of the paddle. */
  maxBounceAngle: (62 * Math.PI) / 180,
  /** Share of paddle speed added to the bounce angle (radians per unit/s). */
  spin: 0.00012,
});

export const BALL = Object.freeze({
  radius: 9,
  megaRadius: 13,
  maxCount: 8,
  /** Random launch angle either side of vertical. */
  launchSpread: 0.38,
  /** Rally speed-up: each paddle hit adds this share, up to the limit. */
  boostPerHit: 0.012,
  maxBoost: 1.18,
  /** Direction limits that prevent endless horizontal or vertical loops. */
  minVertical: 0.28,
  minHorizontal: 0.07,
  /** Seconds without touching a brick before the path gets nudged. */
  stallSeconds: 9,
  stallNudge: 0.22,
});

export const DIFFICULTY = Object.freeze({
  easy: Object.freeze({ speed: 0.85, lives: 5, paddle: 1.16, drops: 1.35, threatPace: 0.75, score: 0.8 }),
  normal: Object.freeze({ speed: 1, lives: 3, paddle: 1, drops: 1, threatPace: 1, score: 1 }),
  hard: Object.freeze({ speed: 1.14, lives: 3, paddle: 0.88, drops: 0.85, threatPace: 1.25, score: 1.25 }),
});

export const SCORING = Object.freeze({
  hitPoints: 20,
  comboWindow: 3.5,
  comboStep: 5,
  multiplierPerStep: 0.5,
  maxMultiplier: 4,
  chainBonus: 50,
  /** Chain depth from which the "system critical" praise appears. */
  criticalChain: 3,
  clearBonusPerLevel: 1000,
  lifeBonus: 500,
  perfectBonus: 2500,
  /** A full bar takes about forty bricks: roughly one purge per level. */
  energyPerHit: 1,
  energyPerDestroy: 2.5,
  energyMax: 100,
});

export const TIMING = Object.freeze({
  /** Pause between the last brick and the level summary, to see the effects. */
  levelClearDelay: 1.25,
  gameOverDelay: 1.1,
});

/**
 * Power-ups. `weight` sets how often each one drops; `duration` is in seconds.
 * Catching an active timed power-up again restarts its timer (no stacking).
 */
export const POWERUPS = Object.freeze({
  multiball: Object.freeze({ color: '#22e0ff', weight: 3, copies: 2, spread: 0.36 }),
  mega: Object.freeze({ color: '#ff9a3d', weight: 2, duration: 8, damage: 99 }),
  wide: Object.freeze({ color: '#45eea6', weight: 3, duration: 12, widthFactor: 1.5, cancels: 'malware' }),
  laser: Object.freeze({ color: '#ff5f93', weight: 2, duration: 9, interval: 0.38 }),
  slow: Object.freeze({ color: '#9db8ff', weight: 2, duration: 8, speedFactor: 0.65 }),
  shield: Object.freeze({ color: '#ffd95a', weight: 2, duration: 20 }),
  /** Hazard dropped by viruses. It never appears as a random reward. */
  malware: Object.freeze({
    color: '#ff2f6d', weight: 0, duration: 6, widthFactor: 0.65, cancels: 'wide', hazard: true,
  }),
});

export const CAPSULE = Object.freeze({
  width: 50,
  height: 28,
  speed: 175,
  hazardSpeed: 150,
  maxFalling: 3,
  /** A special brick drops for certain after this many without a drop. */
  pityBricks: 9,
});

export const LASER = Object.freeze({ speed: 1150, width: 5, length: 24, inset: 12, maxShots: 24 });

export const SHIELD_Y = WORLD.height - 16;

export const PURGE = Object.freeze({ damage: 1, rowDelay: 0.07 });
