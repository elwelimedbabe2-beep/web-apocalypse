/**
 * A fixed-size particle pool. Particles are recycled, so a long chain reaction
 * can never grow memory or draw cost beyond the limit.
 */
export const MAX_PARTICLES = 360;

export class ParticleSystem {
  #pool;
  #count = 0;
  #cursor = 0;

  constructor(capacity = MAX_PARTICLES) {
    this.#pool = Array.from({ length: capacity }, () => ({}));
  }

  get capacity() {
    return this.#pool.length;
  }

  get count() {
    return this.#count;
  }

  /** Live particles are the first `count` entries. */
  get items() {
    return this.#pool;
  }

  /** When full, the new particle replaces an existing one in rotation. */
  spawn({ x, y, vx = 0, vy = 0, life = 0.6, size = 4, color = '#ffffff', gravity = 0, drag = 2, glyph = null }) {
    let particle;
    if (this.#count < this.#pool.length) {
      particle = this.#pool[this.#count];
      this.#count += 1;
    } else {
      this.#cursor = (this.#cursor + 1) % this.#pool.length;
      particle = this.#pool[this.#cursor];
    }
    particle.x = x;
    particle.y = y;
    particle.vx = vx;
    particle.vy = vy;
    particle.age = 0;
    particle.life = life;
    particle.size = size;
    particle.color = color;
    particle.gravity = gravity;
    particle.drag = drag;
    particle.glyph = glyph;
  }

  update(dt) {
    let index = 0;
    while (index < this.#count) {
      const particle = this.#pool[index];
      particle.age += dt;
      if (particle.age >= particle.life) {
        // Swap with the last live particle: removal without allocation.
        this.#count -= 1;
        this.#pool[index] = this.#pool[this.#count];
        this.#pool[this.#count] = particle;
        continue;
      }
      const damping = Math.exp(-particle.drag * dt);
      particle.vx *= damping;
      particle.vy = particle.vy * damping + particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      index += 1;
    }
  }

  clear() {
    this.#count = 0;
  }
}
