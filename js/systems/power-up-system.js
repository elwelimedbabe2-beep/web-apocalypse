/**
 * Power-up capsules and their effects. Effects are data (a remaining time per
 * id) that the engine queries, so pausing and resetting need no extra care:
 * time only passes through update(), and reset() forgets everything.
 */
import { BALL, CAPSULE, LASER, POWERUPS, WORLD } from '../core/game-config.js';
import { Ball } from '../entities/ball.js';
import { Capsule, LaserShot } from '../entities/projectile.js';

export function pickWeighted(random, table = POWERUPS) {
  const entries = Object.entries(table).filter(([, definition]) => definition.weight > 0);
  let ticket = random() * entries.reduce((sum, [, definition]) => sum + definition.weight, 0);
  for (const [id, definition] of entries) {
    ticket -= definition.weight;
    if (ticket < 0) return id;
  }
  return entries.at(-1)[0];
}

export class PowerUpSystem {
  #events;
  #random;
  #dropFactor;
  /** id -> seconds remaining */
  #timers = new Map();
  #laserWait = 0;
  #dryStreak = 0;

  constructor({ events, random, dropFactor = () => 1 }) {
    this.#events = events;
    this.#random = random;
    this.#dropFactor = dropFactor;
    this.capsules = [];
    this.shots = [];
    events.on('brick:destroyed', ({ brick }) => this.#considerDrop(brick));
    events.on('virus:attack', ({ x, y }) => this.#dropHazard(x, y));
  }

  reset() {
    this.capsules = [];
    this.shots = [];
    this.#timers.clear();
    this.#laserWait = 0;
    this.#dryStreak = 0;
  }

  isActive(id) {
    return this.#timers.has(id);
  }

  remaining(id) {
    return this.#timers.get(id) ?? 0;
  }

  /** Timed effects currently running, for the HUD. */
  get active() {
    return [...this.#timers].map(([id, remaining]) => ({ id, remaining, duration: POWERUPS[id].duration }));
  }

  /** Wide and malware cancel each other, so at most one factor applies. */
  get paddleFactor() {
    const id = ['wide', 'malware'].find((entry) => this.isActive(entry));
    return id ? POWERUPS[id].widthFactor : 1;
  }

  get speedFactor() {
    return this.isActive('slow') ? POWERUPS.slow.speedFactor : 1;
  }

  spawn(type, x, y) {
    const capsule = new Capsule(type, x, y, { hazard: Boolean(POWERUPS[type].hazard) });
    this.capsules.push(capsule);
    this.#events.emit('powerup:spawn', { type, x, y });
    return capsule;
  }

  /** Applies a caught power-up. `world.balls` receives any extra balls. */
  activate(type, world) {
    const definition = POWERUPS[type];
    if (type === 'multiball') this.#splitBalls(world.balls);
    if (definition.cancels) this.#timers.delete(definition.cancels);
    if (definition.duration) this.#timers.set(type, definition.duration);
    if (type === 'laser') this.#laserWait = 0;
    this.#events.emit('powerup:collect', {
      type, hazard: Boolean(definition.hazard), x: world.paddle?.x, y: world.paddle?.y,
    });
  }

  /** @returns {boolean} true when a shield was there to save a ball */
  consumeShield(ball) {
    if (!this.#timers.delete('shield')) return false;
    this.#events.emit('shield:save', { x: ball.x, y: ball.y });
    return true;
  }

  /** @param {{paddle, balls, board, damage}} world */
  update(dt, world) {
    this.#updateTimers(dt);
    this.#updateCapsules(dt, world);
    this.#updateLaser(dt, world);
  }

  #updateTimers(dt) {
    for (const [id, remaining] of this.#timers) {
      if (remaining > dt) {
        this.#timers.set(id, remaining - dt);
      } else {
        this.#timers.delete(id);
        this.#events.emit('powerup:expire', { type: id });
      }
    }
  }

  #updateCapsules(dt, world) {
    this.capsules = this.capsules.filter((capsule) => {
      capsule.y += capsule.speed * dt;
      if (capsule.overlaps(world.paddle)) {
        this.activate(capsule.type, world);
        return false;
      }
      return capsule.y - capsule.height / 2 < WORLD.height;
    });
  }

  #updateLaser(dt, { paddle, board, damage }) {
    if (this.isActive('laser')) {
      this.#laserWait -= dt;
      if (this.#laserWait <= 0 && this.shots.length + 2 <= LASER.maxShots) {
        this.#laserWait = POWERUPS.laser.interval;
        this.shots.push(
          new LaserShot(paddle.left + LASER.inset, paddle.y),
          new LaserShot(paddle.right - LASER.inset, paddle.y),
        );
        this.#events.emit('laser:fire');
      }
    }

    for (const shot of this.shots) {
      const bottom = shot.y + shot.length;
      shot.y -= LASER.speed * dt;
      // Everything swept during this frame; the lowest brick is struck first.
      let target = null;
      for (const brick of board.bricks) {
        if (!brick.isSolid || shot.x < brick.x || shot.x > brick.x + brick.width) continue;
        if (brick.y > bottom || brick.y + brick.height < shot.y) continue;
        if (!target || brick.y > target.y) target = brick;
      }
      if (target) {
        shot.alive = false;
        damage.damage(target, { source: 'laser', amount: 1 });
      } else if (shot.y + shot.length < 0) {
        shot.alive = false;
      }
    }
    this.shots = this.shots.filter((shot) => shot.alive);
  }

  #splitBalls(balls) {
    const { copies, spread } = POWERUPS.multiball;
    for (const source of [...balls]) {
      for (let index = 0; index < copies && balls.length < BALL.maxCount; index += 1) {
        const ball = new Ball({ x: source.x, y: source.y, radius: source.radius });
        ball.setDirection(source.dirX, source.dirY);
        ball.rotate(index % 2 ? -spread : spread);
        ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
        balls.push(ball);
      }
    }
  }

  #considerDrop(brick) {
    const { dropChance } = brick.definition;
    let chance = dropChance * this.#dropFactor();
    // Bad luck protection, counted on special bricks only.
    if (dropChance >= 0.1) {
      this.#dryStreak += 1;
      if (this.#dryStreak >= CAPSULE.pityBricks) chance = 1;
    }
    if (!brick.carrier) {
      const falling = this.capsules.filter((capsule) => !capsule.hazard).length;
      if (falling >= CAPSULE.maxFalling || this.#random() >= chance) return;
    }
    this.#dryStreak = 0;
    this.spawn(pickWeighted(this.#random), brick.centerX, brick.centerY);
  }

  #dropHazard(x, y) {
    if (!this.capsules.some((capsule) => capsule.hazard)) this.spawn('malware', x, y);
  }
}
