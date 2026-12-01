/**
 * The application's only requestAnimationFrame loop. Calling start() while it
 * is already running is a no-op, so duplicate loops cannot exist.
 */
export class GameLoop {
  #frameId = null;
  #lastTime = null;
  #onFrame;
  #requestFrame;
  #cancelFrame;
  #maxDelta;

  constructor(onFrame, {
    requestFrame = (callback) => requestAnimationFrame(callback),
    cancelFrame = (id) => cancelAnimationFrame(id),
    maxDelta = 1 / 20,
  } = {}) {
    this.#onFrame = onFrame;
    this.#requestFrame = requestFrame;
    this.#cancelFrame = cancelFrame;
    this.#maxDelta = maxDelta;
  }

  get isRunning() {
    return this.#frameId !== null;
  }

  start() {
    if (this.isRunning) return false;
    // Forget the old timestamp so time spent stopped is never simulated.
    this.#lastTime = null;
    this.#frameId = this.#requestFrame(this.#tick);
    return true;
  }

  stop() {
    if (!this.isRunning) return;
    this.#cancelFrame(this.#frameId);
    this.#frameId = null;
  }

  #tick = (time) => {
    const elapsed = this.#lastTime === null ? 0 : (time - this.#lastTime) / 1000;
    this.#lastTime = time;
    // Scheduled before the callback so that the callback may call stop().
    this.#frameId = this.#requestFrame(this.#tick);
    this.#onFrame(Math.min(Math.max(elapsed, 0), this.#maxDelta), time);
  };
}
