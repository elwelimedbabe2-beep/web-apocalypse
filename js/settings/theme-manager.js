/** Applies the effective theme to the document and follows the device. */
export class ThemeManager {
  #preferences;
  #root;
  #meta;
  #listeners = new Set();

  constructor({ preferences, root, metaThemeColor, darkQuery }) {
    this.#preferences = preferences;
    this.#root = root;
    this.#meta = metaThemeColor;

    preferences.onChange((name) => {
      if (name === 'theme') this.apply();
    });
    darkQuery?.addEventListener?.('change', () => preferences.deviceChanged('theme'));
  }

  apply() {
    const theme = this.#preferences.get('theme');
    this.#root.dataset.theme = theme;
    const background = getComputedStyle(this.#root).getPropertyValue('--bg-0').trim();
    if (background) this.#meta?.setAttribute('content', background);
    for (const listener of this.#listeners) listener(theme);
  }

  /** Canvas renderers subscribe to re-read their colors. */
  onApply(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
