/**
 * Animated praise phrases and short status messages over the playfield. They
 * are DOM elements so that Arabic shapes and wraps correctly.
 */
const MAX_TOASTS = 2;

export class NotificationManager {
  #praise;
  #toasts;
  #i18n;

  constructor({ praiseRoot, toastRoot, i18n, events }) {
    this.#praise = praiseRoot;
    this.#toasts = toastRoot;
    this.#i18n = i18n;
    events.on('praise', ({ key, count }) => this.praise(key, count));
    events.on('life:lost', ({ lives }) => {
      if (lives > 0) this.toast('toast.lifeLost', 'danger');
    });
    events.on('powerup:collect', ({ type, hazard }) => {
      if (hazard) this.toast('toast.malware', 'danger');
      else this.toast(`powerups.${type}.name`);
    });
    events.on('shield:save', () => this.toast('toast.shieldSaved'));
    events.on('virus:infect', () => this.toast('toast.virusInfect', 'danger'));
    events.on('virus:born', () => this.toast('toast.virusBorn', 'danger'));
    events.on('purge', () => this.toast('toast.purge'));
  }

  praise(key, count) {
    const element = this.#create('praise__text', this.#i18n.t(`praise.${key}`, { count }));
    element.dataset.kind = key;
    this.#praise.replaceChildren(element);
  }

  /** @param {string} key full translation key */
  toast(key, kind = 'info') {
    const element = this.#create('toast', this.#i18n.t(key));
    element.dataset.kind = kind;
    this.#toasts.append(element);
    while (this.#toasts.children.length > MAX_TOASTS) this.#toasts.firstElementChild.remove();
  }

  clear() {
    this.#praise.replaceChildren();
    this.#toasts.replaceChildren();
  }

  #create(className, text) {
    const element = document.createElement('p');
    element.className = className;
    element.textContent = text;
    element.addEventListener('animationend', () => element.remove());
    return element;
  }
}
