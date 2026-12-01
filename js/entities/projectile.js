/** Things in flight other than balls: laser shots and falling capsules. */
import { CAPSULE, LASER } from '../core/game-config.js';

export class LaserShot {
  /** @param {number} y bottom end of the beam */
  constructor(x, y) {
    this.x = x;
    this.y = y - LASER.length;
    this.width = LASER.width;
    this.length = LASER.length;
    this.alive = true;
  }
}

export class Capsule {
  /** @param {number} x centre @param {number} y centre */
  constructor(type, x, y, { hazard = false } = {}) {
    this.type = type;
    this.x = x;
    this.y = y;
    this.width = CAPSULE.width;
    this.height = CAPSULE.height;
    this.hazard = hazard;
    this.speed = hazard ? CAPSULE.hazardSpeed : CAPSULE.speed;
  }

  overlaps(paddle) {
    return this.y + this.height / 2 >= paddle.y
      && this.y - this.height / 2 <= paddle.y + paddle.height
      && Math.abs(this.x - paddle.x) <= (this.width + paddle.width) / 2;
  }
}
