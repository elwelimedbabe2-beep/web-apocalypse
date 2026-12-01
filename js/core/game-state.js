export const GameState = Object.freeze({
  MENU: 'MENU',
  SETTINGS: 'SETTINGS',
  HOW_TO_PLAY: 'HOW_TO_PLAY',
  ABOUT: 'ABOUT',
  READY: 'READY',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETED: 'LEVEL_COMPLETED',
  GAME_OVER: 'GAME_OVER',
});

const { MENU, SETTINGS, HOW_TO_PLAY, ABOUT, READY, PLAYING, PAUSED, LEVEL_COMPLETED, GAME_OVER } = GameState;

const TRANSITIONS = Object.freeze({
  [MENU]: [SETTINGS, HOW_TO_PLAY, ABOUT, READY],
  [SETTINGS]: [MENU, PAUSED],
  [HOW_TO_PLAY]: [MENU],
  [ABOUT]: [MENU],
  [READY]: [PLAYING, PAUSED],
  [PLAYING]: [READY, PAUSED, LEVEL_COMPLETED, GAME_OVER],
  [PAUSED]: [READY, PLAYING, SETTINGS, MENU],
  [LEVEL_COMPLETED]: [READY, MENU],
  [GAME_OVER]: [READY, MENU],
});

/** Single source of truth for what the application is currently doing. */
export class GameStateMachine {
  #current;
  #resumeState = null;
  #settingsOrigin = null;
  #listeners = new Set();

  constructor(initialState = MENU) {
    this.#current = initialState;
  }

  get current() {
    return this.#current;
  }

  /** Gameplay state that was active when the game was paused. */
  get resumeState() {
    return this.#resumeState;
  }

  /** Screen from which the settings were opened. */
  get settingsOrigin() {
    return this.#settingsOrigin;
  }

  is(...states) {
    return states.includes(this.#current);
  }

  can(next) {
    if (!TRANSITIONS[this.#current]?.includes(next)) return false;
    // Settings return only to the screen that opened them.
    if (this.#current === SETTINGS) return next === this.#settingsOrigin;
    // A pause may resume where it left off, or go back to READY (restart).
    if (this.#current === PAUSED && next === PLAYING) return this.#resumeState === PLAYING;
    return true;
  }

  /** @returns {boolean} false when the transition is not allowed */
  transition(next) {
    if (!this.can(next)) return false;
    const previous = this.#current;
    if (next === PAUSED && previous !== SETTINGS) this.#resumeState = previous;
    if (next === SETTINGS) this.#settingsOrigin = previous;
    this.#current = next;
    for (const listener of this.#listeners) listener(next, previous);
    return true;
  }

  onChange(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
