/** Modal windows built on the native <dialog> element, which traps focus. */
export class DialogManager {
  #dialogs;
  #i18n;
  #current = null;
  #resolveConfirm = null;

  constructor(root, i18n) {
    this.#i18n = i18n;
    this.#dialogs = new Map(
      [...root.querySelectorAll('dialog[data-dialog]')].map((element) => [element.dataset.dialog, element]),
    );
    // Escape is handled by the keyboard controller, never by the browser.
    for (const dialog of this.#dialogs.values()) {
      dialog.addEventListener('cancel', (event) => event.preventDefault());
    }
    const confirm = this.#dialogs.get('confirm');
    confirm.addEventListener('click', (event) => {
      const choice = event.target.closest('[data-confirm]');
      if (choice) this.answer(choice.dataset.confirm === 'accept');
    });
  }

  element(name) {
    return this.#dialogs.get(name);
  }

  get current() {
    return this.#current;
  }

  get isConfirming() {
    return this.#resolveConfirm !== null;
  }

  /** Shows one dialog, or none when called with null. */
  show(name) {
    if (name === this.#current) return;
    if (this.#current) this.#dialogs.get(this.#current).close();
    this.#current = name;
    if (name) this.#dialogs.get(name).showModal();
  }

  /** @returns {Promise<boolean>} resolves with the player's choice */
  confirm({ title, message, accept }) {
    this.answer(false);
    const dialog = this.#dialogs.get('confirm');
    dialog.querySelector('[data-confirm-title]').textContent = this.#i18n.t(title);
    dialog.querySelector('[data-confirm-message]').textContent = this.#i18n.t(message);
    dialog.querySelector('[data-confirm="accept"]').textContent = this.#i18n.t(accept);
    dialog.showModal();
    return new Promise((resolve) => {
      this.#resolveConfirm = resolve;
    });
  }

  answer(accepted) {
    const resolve = this.#resolveConfirm;
    if (!resolve) return;
    this.#resolveConfirm = null;
    this.#dialogs.get('confirm').close();
    resolve(accepted);
  }
}
