/**
 * Two-way binding between preference inputs and the preferences manager.
 * Any control with data-setting="name" works, wherever it sits, so the main
 * menu shortcuts and the settings screen share one implementation.
 */
export class SettingsController {
  #root;
  #preferences;
  #i18n;

  constructor({ root, preferences, i18n, dictionaries, isStoragePersistent }) {
    this.#root = root;
    this.#preferences = preferences;
    this.#i18n = i18n;

    // Languages are always listed under their own names.
    for (const element of root.querySelectorAll('[data-language-name]')) {
      element.textContent = dictionaries[element.dataset.languageName].meta.nativeName;
    }
    for (const element of root.querySelectorAll('[data-storage-warning]')) {
      element.hidden = isStoragePersistent;
    }

    root.addEventListener('input', (event) => {
      const input = event.target.closest('input[data-setting]');
      if (!input) return;
      preferences.set(input.dataset.setting, this.#readValue(input));
    });
    preferences.onChange(() => this.render());
  }

  #readValue(input) {
    if (input.type === 'checkbox') return input.checked;
    if (input.type === 'range') return Number(input.value);
    return input.value;
  }

  render() {
    for (const input of this.#root.querySelectorAll('input[data-setting]')) {
      const value = this.#preferences.get(input.dataset.setting);
      if (input.type === 'checkbox') input.checked = value;
      else if (input.type === 'radio') input.checked = input.value === value;
      else if (Number(input.value) !== value) input.value = String(value);
      if (input.type === 'range') input.setAttribute('aria-valuetext', this.#percent(value));
    }
    for (const output of this.#root.querySelectorAll('[data-setting-output]')) {
      output.textContent = this.#percent(this.#preferences.get(output.dataset.settingOutput));
    }
  }

  #percent(fraction) {
    return this.#i18n.t('common.percent', { value: this.#i18n.formatNumber(Math.round(fraction * 100)) });
  }
}
