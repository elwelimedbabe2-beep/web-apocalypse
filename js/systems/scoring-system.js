import { SCORING } from '../core/game-config.js';

/** Combo lengths that earn a shout-out; every tenth step after the last one too. */
const COMBO_PRAISE = new Map([
  [3, 'nice'], [5, 'combo'], [8, 'great'], [12, 'amazing'], [16, 'combo'], [20, 'critical'],
]);

/** Persists the highest score ever reached. */
export class BestScoreStore {
  #storage;
  #key;

  constructor(storage, key) {
    this.#storage = storage;
    this.#key = key;
  }

  get() {
    const value = Number(this.#storage.read(this.#key, 0));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }

  /** @returns {boolean} true when this score is a new record */
  submit(score) {
    if (score <= this.get()) return false;
    this.#storage.write(this.#key, score);
    return true;
  }
}

/** All point, combo and energy rules in one place. */
export class ScoringSystem {
  #events;

  constructor({ events, difficultyFactor = () => 1 }) {
    this.#events = events;
    this.difficultyFactor = difficultyFactor;
    this.reset();
  }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.comboTime = 0;
    this.maxCombo = 0;
    this.energy = 0;
  }

  snapshot() {
    return { score: this.score, maxCombo: this.maxCombo, energy: this.energy };
  }

  restore(snapshot) {
    this.reset();
    Object.assign(this, snapshot);
  }

  get multiplier() {
    const steps = Math.floor(this.combo / SCORING.comboStep);
    return Math.min(SCORING.maxMultiplier, 1 + steps * SCORING.multiplierPerStep);
  }

  get isEnergyFull() {
    return this.energy >= SCORING.energyMax;
  }

  brickHit() {
    this.comboTime = this.combo > 0 ? SCORING.comboWindow : 0;
    this.#addEnergy(SCORING.energyPerHit);
    this.#add(SCORING.hitPoints);
  }

  /** @returns {number} points awarded */
  brickDestroyed(brick, { chainDepth = 0, chargesEnergy = true } = {}) {
    this.combo += 1;
    this.comboTime = SCORING.comboWindow;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (chargesEnergy) this.#addEnergy(SCORING.energyPerDestroy);

    const base = brick.points * this.multiplier + SCORING.chainBonus * chainDepth;
    const points = this.#add(base);
    this.#events.emit('score:gain', { points, x: brick.centerX, y: brick.centerY, chainDepth });

    const praise = COMBO_PRAISE.get(this.combo) ?? (this.combo > 20 && this.combo % 10 === 0 ? 'combo' : null);
    if (chainDepth === SCORING.criticalChain) this.#events.emit('praise', { key: 'critical' });
    else if (praise) this.#events.emit('praise', { key: praise, count: this.combo });
    return points;
  }

  /** @returns {{clear: number, lives: number, perfect: number, total: number}} */
  awardLevel({ levelNumber, lives, perfect }) {
    const bonus = {
      clear: this.#scaled(SCORING.clearBonusPerLevel * levelNumber),
      lives: this.#scaled(SCORING.lifeBonus * lives),
      perfect: perfect ? this.#scaled(SCORING.perfectBonus) : 0,
    };
    bonus.total = bonus.clear + bonus.lives + bonus.perfect;
    this.score += bonus.total;
    if (perfect) this.#events.emit('praise', { key: 'perfect' });
    return bonus;
  }

  breakCombo() {
    this.combo = 0;
    this.comboTime = 0;
  }

  /** @returns {boolean} true when a full energy bar was consumed */
  spendEnergy() {
    if (!this.isEnergyFull) return false;
    this.energy = 0;
    return true;
  }

  update(dt) {
    if (this.comboTime <= 0) return;
    this.comboTime -= dt;
    if (this.comboTime <= 0) this.breakCombo();
  }

  #addEnergy(amount) {
    const wasFull = this.isEnergyFull;
    this.energy = Math.min(SCORING.energyMax, this.energy + amount);
    if (!wasFull && this.isEnergyFull) this.#events.emit('energy:full');
  }

  #scaled(points) {
    return Math.round(points * this.difficultyFactor());
  }

  #add(points) {
    const awarded = this.#scaled(points);
    this.score += awarded;
    return awarded;
  }
}
