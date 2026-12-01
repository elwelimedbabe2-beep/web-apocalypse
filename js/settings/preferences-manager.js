const oneOf = (...values) => (value) => values.includes(value);
const between = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const isBoolean = (value) => typeof value === 'boolean';

/**
 * Every preference, how to validate it and what it is when the player has not
 * chosen. Defaults that depend on the device are functions of `device`.
 */
export const PREFERENCE_SCHEMA = Object.freeze({
  language: { isValid: oneOf('ar', 'fr', 'en'), fallback: (device) => device.language() },
  theme: { isValid: oneOf('dark', 'light'), fallback: (device) => device.theme() },
  masterVolume: { isValid: between(0, 1), fallback: () => 0.8 },
  sfxVolume: { isValid: between(0, 1), fallback: () => 0.8 },
  musicVolume: { isValid: between(0, 1), fallback: () => 0.5 },
  muted: { isValid: isBoolean, fallback: () => false },
  music: { isValid: isBoolean, fallback: () => true },
  difficulty: { isValid: oneOf('easy', 'normal', 'hard'), fallback: () => 'normal' },
  ballSpeed: { isValid: between(0.7, 1.3), fallback: () => 1 },
  paddleSensitivity: { isValid: between(0.5, 2), fallback: () => 1 },
  screenShake: { isValid: isBoolean, fallback: (device) => !device.reducedMotion() },
  effects: { isValid: isBoolean, fallback: (device) => !device.reducedMotion() },
});

/**
 * Player choices layered over device defaults. Only explicit choices are
 * stored, so an untouched preference keeps following the device.
 */
export class PreferencesManager {
  #storage;
  #key;
  #device;
  #chosen = {};
  #listeners = new Set();

  constructor({ storage, key, device }) {
    this.#storage = storage;
    this.#key = key;
    this.#device = device;

    const saved = storage.read(key, {});
    if (saved && typeof saved === 'object') {
      for (const [name, rule] of Object.entries(PREFERENCE_SCHEMA)) {
        if (rule.isValid(saved[name])) this.#chosen[name] = saved[name];
      }
    }
  }

  get(name) {
    const rule = PREFERENCE_SCHEMA[name];
    if (!rule) throw new Error(`Unknown preference: ${name}`);
    return name in this.#chosen ? this.#chosen[name] : rule.fallback(this.#device);
  }

  isChosen(name) {
    return name in this.#chosen;
  }

  /** Records an explicit player choice. */
  set(name, value) {
    if (!PREFERENCE_SCHEMA[name]?.isValid(value)) return false;
    this.#chosen[name] = value;
    this.#persist();
    this.#notify(name);
    return true;
  }

  /** Forgets choices so those preferences follow the device again. */
  clear(...names) {
    for (const name of names) delete this.#chosen[name];
    this.#persist();
    for (const name of names) this.#notify(name);
  }

  /** Call when the device preference changes while the game is open. */
  deviceChanged(name) {
    if (!this.isChosen(name)) this.#notify(name);
  }

  onChange(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #persist() {
    this.#storage.write(this.#key, { ...this.#chosen });
  }

  #notify(name) {
    const value = this.get(name);
    for (const listener of this.#listeners) listener(name, value);
  }
}
