/**
 * Touch input. A finger anywhere on the game screen steers the paddle, so it
 * never has to cover the ball; a short tap launches.
 */
const TAP_DISTANCE = 14;
const TAP_MILLISECONDS = 400;

export class TouchController {
  #abort = new AbortController();
  #finger = null;

  constructor({ surface, onMove, onTap }) {
    const signal = this.#abort.signal;

    surface.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch' || this.#finger || event.target.closest('button')) return;
      this.#finger = {
        id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false,
      };
      onMove(event.clientX);
    }, { signal });

    surface.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.#finger?.id) return;
      const travelled = Math.hypot(event.clientX - this.#finger.x, event.clientY - this.#finger.y);
      if (travelled > TAP_DISTANCE) this.#finger.moved = true;
      onMove(event.clientX);
    }, { signal });

    surface.addEventListener('pointerup', (event) => {
      if (event.pointerId !== this.#finger?.id) return;
      const isTap = !this.#finger.moved && event.timeStamp - this.#finger.time < TAP_MILLISECONDS;
      this.#finger = null;
      if (isTap) onTap();
    }, { signal });

    surface.addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.#finger?.id) this.#finger = null;
    }, { signal });

    // Stops the page scrolling or zooming under the finger (older iOS Safari).
    surface.addEventListener('touchmove', (event) => event.preventDefault(), { signal, passive: false });
  }

  reset() {
    this.#finger = null;
  }

  destroy() {
    this.#abort.abort();
  }
}
