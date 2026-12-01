/**
 * An energy ball. Only the direction is stored: speed is derived by the engine
 * every step, so settings and slow motion apply instantly and never accumulate
 * rounding errors.
 */
export class Ball {
  constructor({ x, y, radius }) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.dirX = 0;
    this.dirY = -1;
    /** Resting on the paddle, waiting to be launched. */
    this.attached = false;
    /** Horizontal position relative to the paddle centre while attached. */
    this.offset = 0;
    this.lost = false;
    /** Bricks a mega ball is currently passing through (hit once per pass). */
    this.piercing = new Set();
    this.timeSinceBrick = 0;
  }

  setDirection(x, y) {
    const length = Math.hypot(x, y) || 1;
    this.dirX = x / length;
    this.dirY = y / length;
  }

  /** @param {number} angle radians from straight up; positive is rightwards */
  launch(angle) {
    this.setDirection(Math.sin(angle), -Math.cos(angle));
    this.attached = false;
    this.timeSinceBrick = 0;
  }

  rotate(angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.setDirection(this.dirX * cos - this.dirY * sin, this.dirX * sin + this.dirY * cos);
  }

  /** Keeps the path away from nearly horizontal or nearly vertical lines. */
  enforceMinimumAngles(minVertical, minHorizontal) {
    const signX = this.dirX < 0 ? -1 : 1;
    const signY = this.dirY > 0 ? 1 : -1;
    if (Math.abs(this.dirY) < minVertical) {
      this.dirY = signY * minVertical;
      this.dirX = signX * Math.sqrt(1 - minVertical ** 2);
    } else if (Math.abs(this.dirX) < minHorizontal) {
      this.dirX = signX * minHorizontal;
      this.dirY = signY * Math.sqrt(1 - minHorizontal ** 2);
    }
  }
}
