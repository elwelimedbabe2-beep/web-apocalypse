import { TAU, randomRange } from '../utils/math-utils.js';
import { resizeCanvas } from '../utils/canvas-utils.js';

const AREA_PER_PARTICLE = 22000;
const MAX_PARTICLES = 70;
const GLYPHS = ['0', '1', '<', '>', '{', '}', ';'];
const COLOR_TOKENS = ['--cyan', '--blue', '--violet'];

/** Slowly drifting digital particles behind the menus. */
export class MenuBackground {
  #canvas;
  #ctx;
  #particles = [];
  #colors = [];
  #width = 0;
  #height = 0;
  #scale = 1;
  #time = 0;
  #random;

  constructor(canvas, random = Math.random) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#random = random;
    this.refreshColors();
    this.resize();
  }

  /** Re-reads theme colors; call after the theme changes. */
  refreshColors() {
    const styles = getComputedStyle(document.documentElement);
    this.#colors = COLOR_TOKENS.map((token) => styles.getPropertyValue(token).trim() || '#22e0ff');
  }

  resize() {
    this.#width = window.innerWidth;
    this.#height = window.innerHeight;
    this.#scale = resizeCanvas(this.#canvas, this.#width, this.#height, this.#width, 1.5);
    const count = Math.min(MAX_PARTICLES, Math.round((this.#width * this.#height) / AREA_PER_PARTICLE));
    this.#particles = Array.from({ length: count }, () => this.#createParticle(true));
  }

  #createParticle(anywhere) {
    const depth = randomRange(this.#random, 0.35, 1);
    return {
      x: randomRange(this.#random, 0, this.#width),
      y: anywhere ? randomRange(this.#random, 0, this.#height) : this.#height + 20,
      depth,
      speed: 8 + depth * 22,
      sway: randomRange(this.#random, 0, TAU),
      color: Math.floor(this.#random() * COLOR_TOKENS.length),
      glyph: this.#random() < 0.35 ? GLYPHS[Math.floor(this.#random() * GLYPHS.length)] : null,
    };
  }

  update(dt) {
    this.#time += dt;
    for (let index = 0; index < this.#particles.length; index += 1) {
      const particle = this.#particles[index];
      particle.y -= particle.speed * dt;
      if (particle.y < -20) this.#particles[index] = this.#createParticle(false);
    }
  }

  render() {
    const ctx = this.#ctx;
    ctx.setTransform(this.#scale, 0, 0, this.#scale, 0, 0);
    ctx.clearRect(0, 0, this.#width, this.#height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const particle of this.#particles) {
      const x = particle.x + Math.sin(this.#time * 0.5 + particle.sway) * 10 * particle.depth;
      ctx.globalAlpha = 0.12 + particle.depth * 0.38;
      ctx.fillStyle = this.#colors[particle.color];
      if (particle.glyph) {
        ctx.font = `${Math.round(9 + particle.depth * 7)}px ui-monospace, monospace`;
        ctx.fillText(particle.glyph, x, particle.y);
      } else {
        const size = 1 + particle.depth * 2.4;
        ctx.fillRect(x - size / 2, particle.y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }
}
