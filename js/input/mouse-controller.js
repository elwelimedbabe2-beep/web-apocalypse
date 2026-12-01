/** Mouse and pen input: moving steers the paddle, clicking the stage launches. */
export class MouseController {
  #abort = new AbortController();

  constructor({ surface, stage, onMove, onPress }) {
    const signal = this.#abort.signal;
    surface.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') onMove(event.clientX);
    }, { signal });

    stage.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch' || event.button !== 0 || event.target.closest('button')) return;
      event.preventDefault();
      onMove(event.clientX);
      onPress();
    }, { signal });
  }

  destroy() {
    this.#abort.abort();
  }
}
