/**
 * Turns game events into visual feedback. It holds data only; drawing lives in
 * rendering/effects-renderer.js. All timing uses delta time, so effects freeze
 * with the game.
 *
 * With heavy effects off, only the cues that carry information remain: score
 * numbers, lightning paths, repair beams and brick fade-outs.
 */
import { POWERUPS, SHIELD_Y, WORLD } from '../core/game-config.js';
import { randomRange, TAU } from '../utils/math-utils.js';
import { ParticleSystem } from './particle-system.js';

const MAX_PER_LIST = 28;
const SHAKE_PIXELS = 13;
const SHAKE_DECAY = 1.7;

export class EffectsSystem {
  #preferences;
  #random;
  #pending = [];
  #trauma = 0;
  #time = 0;

  constructor({ events, preferences, random = Math.random }) {
    this.#preferences = preferences;
    this.#random = random;
    this.particles = new ParticleSystem();
    /** Shockwaves, lightning, beams, floating numbers, fading bricks, tints. */
    this.rings = [];
    this.arcs = [];
    this.beams = [];
    this.texts = [];
    this.ghosts = [];
    this.flashes = [];
    this.#subscribe(events);
  }

  get isRich() {
    return this.#preferences.get('effects');
  }

  /** Camera offset. Smooth noise scaled by trauma squared feels natural. */
  get shake() {
    if (this.#trauma <= 0 || !this.#preferences.get('screenShake')) return { x: 0, y: 0 };
    const strength = this.#trauma ** 2 * SHAKE_PIXELS;
    return {
      x: strength * (Math.sin(this.#time * 61) + Math.sin(this.#time * 37 + 1)) * 0.5,
      y: strength * (Math.sin(this.#time * 53 + 2) + Math.sin(this.#time * 43)) * 0.5,
    };
  }

  clear() {
    this.particles.clear();
    for (const list of [this.rings, this.arcs, this.beams, this.texts, this.ghosts, this.flashes]) list.length = 0;
    this.#pending = [];
    this.#trauma = 0;
  }

  update(dt) {
    if (dt <= 0) return;
    this.#time += dt;
    this.#trauma = Math.max(0, this.#trauma - SHAKE_DECAY * dt);
    if (!this.isRich) this.particles.clear();
    this.particles.update(dt);
    for (const list of [this.rings, this.arcs, this.beams, this.texts, this.ghosts, this.flashes]) {
      for (let index = list.length - 1; index >= 0; index -= 1) {
        list[index].age += dt;
        if (list[index].age >= list[index].life) list.splice(index, 1);
      }
    }
    this.#pending = this.#pending.filter((task) => {
      task.delay -= dt;
      if (task.delay > 0) return true;
      task.run();
      return false;
    });
  }

  /* ---------------- Building blocks ---------------- */

  #add(list, item) {
    list.push({ age: 0, ...item });
    if (list.length > MAX_PER_LIST) list.shift();
  }

  #shakeBy(amount) {
    this.#trauma = Math.min(1, this.#trauma + amount);
  }

  #burst(x, y, count, { color, speed = 220, life = 0.6, size = 5, gravity = 260, glyphs = null, spreadX = 0, spreadY = 0 }) {
    if (!this.isRich) return;
    const random = this.#random;
    for (let index = 0; index < count; index += 1) {
      const angle = random() * TAU;
      const velocity = randomRange(random, speed * 0.25, speed);
      this.particles.spawn({
        x: x + (random() - 0.5) * spreadX,
        y: y + (random() - 0.5) * spreadY,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: randomRange(random, life * 0.55, life),
        size: randomRange(random, size * 0.5, size),
        color,
        gravity,
        glyph: glyphs ? glyphs[Math.floor(random() * glyphs.length)] : null,
      });
    }
  }

  #ring(x, y, color, radius, { life = 0.45, width = 5 } = {}) {
    if (this.isRich) this.#add(this.rings, { x, y, color, radius, life, width });
  }

  #flash(color, strength, life = 0.35) {
    if (this.isRich) this.#add(this.flashes, { color, strength, life });
  }

  #later(delay, run) {
    this.#pending.push({ delay, run });
  }

  #celebrate() {
    const colors = ['#22e0ff', '#ab74ff', '#ffd95a', '#45eea6'];
    for (let index = 0; index < 7; index += 1) {
      this.#later(index * 0.16, () => {
        const x = randomRange(this.#random, 100, WORLD.width - 100);
        const y = randomRange(this.#random, 160, 520);
        const color = colors[index % colors.length];
        this.#ring(x, y, color, 90, { life: 0.6, width: 3 });
        this.#burst(x, y, 30, { color, speed: 320, life: 1.2, size: 7, gravity: 300 });
      });
    }
  }

  /* ---------------- Event reactions ---------------- */

  #subscribe(events) {
    const on = (name, listener) => events.on(name, listener);

    on('level:loaded', () => this.clear());
    on('session:ended', () => this.clear());

    on('brick:destroyed', ({ brick }) => {
      const { centerX: x, centerY: y, type } = brick;
      const { color } = brick.definition;
      this.#add(this.ghosts, { brick, life: 0.24 });
      if (type === 'database') {
        this.#burst(x, y, 26, { color, speed: 260, life: 1, size: 17, gravity: 190, glyphs: ['0', '1'], spreadX: 60 });
        this.#ring(x, y, color, 70);
      } else if (type === 'virus') {
        this.#burst(x, y, 28, { color, speed: 300, life: 0.8, size: 9, gravity: 0, spreadX: 20 });
        this.#ring(x, y, color, 85, { width: 7 });
        this.#ring(x, y, '#ab74ff', 55, { life: 0.6 });
        this.#shakeBy(0.18);
      } else {
        this.#burst(x, y, 13, { color, spreadX: brick.width * 0.8, spreadY: brick.height * 0.6 });
      }
    });

    on('brick:hit', ({ brick }) => {
      this.#burst(brick.centerX, brick.centerY, 5, { color: '#ffffff', speed: 150, life: 0.3, size: 3, spreadX: brick.width * 0.5 });
    });

    on('score:gain', ({ x, y, points, chainDepth }) => {
      this.#add(this.texts, { x, y, value: points, life: 0.85, chain: chainDepth > 0 });
    });

    on('explosion', ({ x, y, chainDepth }) => {
      this.#ring(x, y, '#ffb52e', 130, { life: 0.42, width: 9 });
      this.#ring(x, y, '#fff3cf', 80, { life: 0.28, width: 4 });
      this.#burst(x, y, 22, { color: '#ff8a2e', speed: 360, life: 0.65, size: 8, gravity: 120 });
      this.#shakeBy(chainDepth > 1 ? 0.2 : 0.34);
      this.#flash('#ff8a2e', 0.1, 0.25);
    });

    on('electric', ({ arcs }) => {
      for (const arc of arcs) {
        this.#add(this.arcs, { ...arc, life: 0.32, seed: this.#random() * 100 });
        this.#burst(arc.x2, arc.y2, 5, { color: '#ffe84a', speed: 170, life: 0.35, size: 3, gravity: 0 });
      }
      this.#shakeBy(0.1);
    });

    on('shield:hit', ({ brick }) => this.#ring(brick.centerX, brick.centerY, '#ffa047', 60, { life: 0.3, width: 3 }));
    on('shield:down', ({ brick }) => {
      this.#ring(brick.centerX, brick.centerY, '#ffd59a', 90);
      this.#burst(brick.centerX, brick.centerY, 18, { color: '#ffa047', speed: 260, size: 6, spreadX: brick.width });
      this.#shakeBy(0.16);
    });
    on('shield:up', ({ brick }) => this.#ring(brick.centerX, brick.centerY, '#ffa047', 70));

    on('virus:infect', ({ source, target }) => {
      this.#add(this.beams, {
        x1: source.centerX, y1: source.centerY, x2: target.centerX, y2: target.centerY, color: '#ff2f6d', life: 0.7, wave: 7,
      });
      this.#burst(target.centerX, target.centerY, 9, { color: '#ff2f6d', speed: 100, life: 0.7, gravity: 0 });
    });
    on('virus:born', ({ brick }) => {
      this.#ring(brick.centerX, brick.centerY, '#ff2f6d', 100, { life: 0.6 });
      this.#flash('#ff2f6d', 0.12);
    });

    on('regen', ({ source, target }) => {
      this.#add(this.beams, {
        x1: source.centerX, y1: source.centerY, x2: target.centerX, y2: target.centerY, color: '#3fe58c', life: 0.6, wave: 3,
      });
      this.#burst(target.centerX, target.centerY, 7, { color: '#b8ffd6', speed: 60, life: 0.8, size: 15, gravity: -90, glyphs: ['+'] });
    });

    on('ball:paddle', ({ x, y }) => this.#burst(x, y + 8, 7, { color: '#22e0ff', speed: 160, life: 0.35, size: 4 }));
    on('ball:wall', ({ x, y }) => this.#burst(x, y, 4, { color: '#8fb4ff', speed: 110, life: 0.3, size: 3, gravity: 0 }));

    on('powerup:collect', ({ type, x = WORLD.width / 2, y = WORLD.height - 70 }) => {
      const { color, hazard } = POWERUPS[type];
      this.#ring(x, y, color, 130, { life: 0.5 });
      this.#burst(x, y, 20, { color, speed: 280, life: 0.7, size: 6, gravity: -120, spreadX: 100 });
      if (hazard) {
        this.#flash(color, 0.2);
        this.#shakeBy(0.4);
      }
    });

    on('shield:save', ({ x }) => {
      this.#ring(x, SHIELD_Y, POWERUPS.shield.color, 160, { life: 0.55, width: 6 });
      this.#burst(x, SHIELD_Y, 24, { color: POWERUPS.shield.color, speed: 300, gravity: 300, spreadX: 120 });
      this.#shakeBy(0.2);
    });

    on('purge', () => {
      this.#flash('#22e0ff', 0.22, 0.55);
      if (this.isRich) this.#add(this.rings, { x: WORLD.width / 2, y: WORLD.height, color: '#22e0ff', radius: WORLD.height * 1.05, life: 0.85, width: 14 });
      this.#shakeBy(0.45);
    });

    on('life:lost', () => {
      this.#flash('#ff3b64', 0.3, 0.55);
      this.#burst(WORLD.width / 2, WORLD.height - 8, 34, { color: '#ff5876', speed: 340, life: 0.8, gravity: 200, spreadX: WORLD.width * 0.8 });
      this.#shakeBy(0.55);
    });

    on('level:cleared', () => this.#celebrate());

    on('game:over', () => {
      this.#flash('#ff1744', 0.35, 1.1);
      for (let index = 0; index < 5; index += 1) {
        this.#later(index * 0.2, () => this.#burst(WORLD.width / 2, 40, 28, {
          color: index % 2 ? '#ff5876' : '#6b2a8f', speed: 130, life: 1.8, size: 8, gravity: 380, spreadX: WORLD.width,
        }));
      }
    });
  }
}
