import { GameState } from './game-state.js';

const SCREEN_BY_STATE = Object.freeze({
  [GameState.MENU]: 'menu',
  [GameState.SETTINGS]: 'settings',
  [GameState.HOW_TO_PLAY]: 'howto',
  [GameState.ABOUT]: 'about',
  [GameState.READY]: 'game',
  [GameState.PLAYING]: 'game',
  [GameState.PAUSED]: 'game',
  [GameState.LEVEL_COMPLETED]: 'game',
  [GameState.GAME_OVER]: 'game',
});

/**
 * Connects buttons to behaviour and keeps the visible screen in step with the
 * state machine. Buttons declare intent with data-action; modules register a
 * handler for each action.
 */
export class AppController {
  #states;
  #screens;
  #actions = new Map();
  #openerByState = new Map();
  #onViewChange;

  constructor({ states, screens, onViewChange = () => {} }) {
    this.#states = states;
    this.#screens = screens;
    this.#onViewChange = onViewChange;

    this.register('how-to-play', () => this.#openPage(GameState.HOW_TO_PLAY, 'how-to-play'));
    this.register('about', () => this.#openPage(GameState.ABOUT, 'about'));
    this.register('settings', () => this.#openPage(GameState.SETTINGS, 'settings'));
    this.register('back', () => this.back());
  }

  register(action, handler) {
    this.#actions.set(action, handler);
  }

  run(action, source) {
    this.#actions.get(action)?.(source);
  }

  /** Delegates clicks and starts mirroring state changes on screen. */
  start(root) {
    root.addEventListener('click', (event) => {
      const source = event.target.closest('[data-action]');
      if (source && !source.disabled) this.run(source.dataset.action, source);
    });
    this.#states.onChange((next, previous) => this.#syncView(next, previous));
    this.#syncView(this.#states.current, null);
  }

  /** Leaves a secondary page for wherever it was opened from. */
  back() {
    if (this.#states.is(GameState.SETTINGS)) {
      this.#states.transition(this.#states.settingsOrigin);
    } else if (this.#states.is(GameState.HOW_TO_PLAY, GameState.ABOUT)) {
      this.#states.transition(GameState.MENU);
    }
  }

  #openPage(state, action) {
    const origin = this.#states.current;
    if (this.#states.can(state)) {
      this.#openerByState.set(origin, action);
      this.#states.transition(state);
    }
  }

  #syncView(state, previous) {
    const screen = SCREEN_BY_STATE[state];
    // Returning from a page puts focus back on the button that opened it.
    const cameBack = previous !== null && SCREEN_BY_STATE[previous] !== screen;
    const opener = cameBack ? this.#openerByState.get(state) : undefined;
    if (screen !== this.#screens.current) {
      this.#screens.show(screen, opener ? `[data-action="${opener}"]` : undefined);
      this.#openerByState.delete(state);
    }
    document.body.dataset.view = screen;
    this.#onViewChange(state, previous);
  }
}
