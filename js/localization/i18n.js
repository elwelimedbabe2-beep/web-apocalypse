function lookup(dictionary, key) {
  return key.split('.').reduce((node, part) => node?.[part], dictionary);
}

/** Central translation service. All visible text goes through `t()`. */
export class I18n {
  #dictionaries;
  #fallback;
  #language;
  #listeners = new Set();

  constructor(dictionaries, { fallback = 'en' } = {}) {
    this.#dictionaries = dictionaries;
    this.#fallback = fallback;
    this.#language = fallback;
  }

  get language() {
    return this.#language;
  }

  get direction() {
    return this.#dictionaries[this.#language].meta.direction;
  }

  get languages() {
    return Object.keys(this.#dictionaries);
  }

  setLanguage(code) {
    const next = code in this.#dictionaries ? code : this.#fallback;
    if (next === this.#language) return;
    this.#language = next;
    for (const listener of this.#listeners) listener(next);
  }

  onChange(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** @param {Record<string, string|number>} [params] values for {placeholders} */
  t(key, params) {
    const text = lookup(this.#dictionaries[this.#language], key)
      ?? lookup(this.#dictionaries[this.#fallback], key);
    if (typeof text !== 'string') {
      console.warn(`Missing translation: ${key}`);
      return key;
    }
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  }

  /** Latin digits in every language so scores stay easy to scan in the HUD. */
  formatNumber(value) {
    return new Intl.NumberFormat(`${this.#language}-u-nu-latn`).format(value);
  }

  /**
   * Applies translations to static markup:
   * data-i18n="key" sets text, data-i18n-attr="aria-label:key;title:key" sets attributes.
   */
  translate(root) {
    for (const element of root.querySelectorAll('[data-i18n]')) {
      element.textContent = this.t(element.dataset.i18n);
    }
    for (const element of root.querySelectorAll('[data-i18n-attr]')) {
      for (const pair of element.dataset.i18nAttr.split(';')) {
        const [attribute, key] = pair.split(':').map((part) => part.trim());
        if (attribute && key) element.setAttribute(attribute, this.t(key));
      }
    }
  }
}
