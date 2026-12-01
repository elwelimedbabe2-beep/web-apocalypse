/** Keeps the live values on the main menu (best score, version) up to date. */
export class MenuController {
  #root;
  #i18n;
  #version;
  #getBestScore;

  constructor({ root, i18n, version, getBestScore }) {
    this.#root = root;
    this.#i18n = i18n;
    this.#version = version;
    this.#getBestScore = getBestScore;
  }

  refresh() {
    const best = this.#i18n.formatNumber(this.#getBestScore());
    for (const element of this.#root.querySelectorAll('[data-best-score]')) {
      element.textContent = best;
    }
    for (const element of this.#root.querySelectorAll('[data-version]')) {
      element.textContent = this.#i18n.t('app.version', { version: this.#version });
    }
  }
}
