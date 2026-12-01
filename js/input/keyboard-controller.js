/**
 * Keyboard input. Physical key codes are used so WASD-position keys work on any
 * layout (including Arabic), and the printed letters work as well on AZERTY.
 */
function directionOf(event) {
  const letter = event.key?.toLowerCase();
  if (event.code === 'ArrowLeft' || event.code === 'KeyA' || letter === 'a') return -1;
  if (event.code === 'ArrowRight' || event.code === 'KeyD' || letter === 'd') return 1;
  return 0;
}

function commandOf(event) {
  if (event.code === 'Space') return 'launch';
  const letter = event.key?.toLowerCase();
  if (event.code === 'KeyP' || letter === 'p') return 'pause';
  if (event.code === 'KeyE' || letter === 'e') return 'purge';
  return null;
}

export class KeyboardController {
  /** Held movement keys: code -> direction, in the order they were pressed. */
  #held = new Map();
  #abort = new AbortController();

  /**
   * @param {object} options
   * @param {(command: 'escape'|'launch'|'pause'|'purge') => void} options.onCommand
   * @param {() => boolean} options.isGameplay whether game keys apply now
   * @param {() => void} [options.onMove] called when a movement key is pressed
   */
  constructor({ target = window, onCommand, isGameplay, onMove = () => {} }) {
    const signal = this.#abort.signal;
    target.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        // preventDefault also stops <dialog> elements closing on their own.
        event.preventDefault();
        if (!event.repeat) onCommand('escape');
        return;
      }
      if (!isGameplay()) return;

      const direction = directionOf(event);
      if (direction !== 0) {
        event.preventDefault();
        this.#held.delete(event.code);
        this.#held.set(event.code, direction);
        onMove();
        return;
      }

      const command = commandOf(event);
      // Space on a focused button must keep activating that button.
      if (!command || (command === 'launch' && event.target.closest?.('button, input, a'))) return;
      event.preventDefault();
      if (!event.repeat) onCommand(command);
    }, { signal });

    target.addEventListener('keyup', (event) => this.#held.delete(event.code), { signal });
    target.addEventListener('blur', () => this.reset(), { signal });
  }

  /** -1, 0 or 1. The most recently pressed key wins. */
  get axis() {
    return [...this.#held.values()].at(-1) ?? 0;
  }

  reset() {
    this.#held.clear();
  }

  destroy() {
    this.#abort.abort();
    this.reset();
  }
}
