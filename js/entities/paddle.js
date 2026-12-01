import { PADDLE, WORLD } from '../core/game-config.js';
import { clamp, damp } from '../utils/math-utils.js';

export class Paddle {
  #keyVelocity = 0;

  constructor() {
    this.x = WORLD.width / 2;
    this.y = PADDLE.y;
    this.height = PADDLE.height;
    this.width = PADDLE.width;
    this.targetWidth = PADDLE.width;
    /** Measured horizontal speed, used to add spin to the bounce. */
    this.velocity = 0;
  }

  get left() {
    return this.x - this.width / 2;
  }

  get right() {
    return this.x + this.width / 2;
  }

  /**
   * @param {{axis: number, targetX: number|null}} input keyboard direction
   *   (-1, 0, 1) and pointer destination in world units
   */
  update(dt, input, sensitivity = 1) {
    if (dt <= 0) return;
    const previous = this.x;
    this.width = damp(this.width, this.targetWidth, PADDLE.resizeSharpness, dt);

    const keyTarget = input.axis * PADDLE.keyboardSpeed * sensitivity;
    this.#keyVelocity = damp(this.#keyVelocity, keyTarget, PADDLE.keyboardSharpness, dt);

    if (input.axis !== 0) {
      this.x += this.#keyVelocity * dt;
    } else if (input.targetX !== null) {
      this.#keyVelocity = 0;
      const eased = damp(this.x, input.targetX, PADDLE.followSharpness, dt);
      const maxStep = PADDLE.maxSpeed * sensitivity * dt;
      this.x += clamp(eased - this.x, -maxStep, maxStep);
    } else {
      this.x += this.#keyVelocity * dt;
    }

    this.x = clamp(this.x, this.width / 2, WORLD.width - this.width / 2);
    this.velocity = (this.x - previous) / dt;
  }
}
