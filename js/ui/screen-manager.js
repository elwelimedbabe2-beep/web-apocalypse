/** Shows exactly one top-level screen and moves keyboard focus with it. */
export class ScreenManager {
  #screens;
  #current = null;

  constructor(root) {
    this.#screens = new Map(
      [...root.querySelectorAll('[data-screen]')].map((element) => [element.dataset.screen, element]),
    );
  }

  get current() {
    return this.#current;
  }

  element(name) {
    return this.#screens.get(name);
  }

  /** @param {string} [focusSelector] element to focus; defaults to [data-autofocus] */
  show(name, focusSelector = '[data-autofocus]') {
    const target = this.#screens.get(name);
    if (!target) throw new Error(`Unknown screen: ${name}`);
    const changed = name !== this.#current;
    for (const [key, element] of this.#screens) {
      element.hidden = key !== name;
    }
    this.#current = name;
    if (changed) target.scrollTop = 0;
    target.querySelector(focusSelector)?.focus({ preventScroll: true });
  }
}
