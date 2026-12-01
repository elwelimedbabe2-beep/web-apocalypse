/**
 * Connects the simulation to the browser: input, canvas sizing, overlays and
 * the player commands (pause, resume, restart, exit).
 */
import { PADDLE, WORLD } from '../core/game-config.js';
import { GameState } from '../core/game-state.js';
import { KeyboardController } from '../input/keyboard-controller.js';
import { MouseController } from '../input/mouse-controller.js';
import { TouchController } from '../input/touch-controller.js';
import { containSize } from '../utils/canvas-utils.js';
import { clamp } from '../utils/math-utils.js';

const OVERLAY_BY_STATE = Object.freeze({
  [GameState.PAUSED]: 'pause',
  [GameState.LEVEL_COMPLETED]: 'complete',
  [GameState.GAME_OVER]: 'gameover',
});
const RUNNING = [GameState.READY, GameState.PLAYING];

export class GameController {
  #app;
  #states;
  #engine;
  #renderer;
  #effects;
  #audio;
  #hud;
  #dialogs;
  #notifications;
  #i18n;
  #preferences;
  #screen;
  #stage;
  #frame;
  #canvas;
  #keyboard;
  #touch;
  #coarsePointer;
  /** Where the pointer asks the paddle to go, in world units. */
  #targetX = null;
  /** True while a confirmation interrupted a running game. */
  #interrupted = false;

  constructor({
    app, states, engine, renderer, effects, audio, hud, dialogs, notifications, i18n, preferences,
    events, screen,
  }) {
    this.#app = app;
    this.#states = states;
    this.#engine = engine;
    this.#renderer = renderer;
    this.#effects = effects;
    this.#audio = audio;
    this.#hud = hud;
    this.#dialogs = dialogs;
    this.#notifications = notifications;
    this.#i18n = i18n;
    this.#preferences = preferences;
    this.#screen = screen;
    this.#stage = screen.querySelector('[data-stage]');
    this.#frame = screen.querySelector('[data-stage-frame]');
    this.#canvas = screen.querySelector('canvas');
    this.#coarsePointer = window.matchMedia('(pointer: coarse)');

    this.#registerActions();
    this.#bindInput();
    this.#bindEnvironment();
    states.onChange((state, previous) => this.#onState(state, previous));
    events.on('level:loaded', () => {
      this.#targetX = null;
      this.#notifications.clear();
      this.#hud.refresh();
      this.#playLevelTransition();
    });
  }

  /** Restarts the scan-line reveal over the playfield. */
  #playLevelTransition() {
    this.#frame.classList.remove('stage__frame--enter');
    // Reading the layout lets the animation start again from the beginning.
    void this.#frame.offsetWidth;
    this.#frame.classList.add('stage__frame--enter');
  }

  /* ---------------- Commands ---------------- */

  #registerActions() {
    const app = this.#app;
    app.register('start', () => this.#newGame());
    app.register('play-again', () => this.#newGame());
    app.register('pause', () => this.pause());
    app.register('resume', () => this.resume());
    app.register('restart', () => this.requestRestart());
    app.register('exit', () => this.requestExit());
    app.register('next-level', () => this.#engine.nextLevel());
    app.register('purge', () => {
      this.#engine.purge();
      this.#canvas.focus({ preventScroll: true });
    });
    app.register('menu', () => this.#leaveToMenu());
  }

  #newGame() {
    if (!this.#states.can(GameState.READY)) return;
    this.#engine.startGame();
    this.#states.transition(GameState.READY);
  }

  pause() {
    if (this.#states.is(...RUNNING)) this.#states.transition(GameState.PAUSED);
  }

  resume() {
    if (this.#states.is(GameState.PAUSED)) this.#states.transition(this.#states.resumeState);
  }

  async requestRestart() {
    await this.#confirmThen('restart', () => this.#engine.restartLevel());
  }

  async requestExit() {
    await this.#confirmThen('exit', () => this.#leaveToMenu());
  }

  /** Pauses, asks, then acts; a refusal returns to exactly where we were. */
  async #confirmThen(kind, action) {
    if (this.#dialogs.isConfirming || !this.#states.is(...RUNNING, GameState.PAUSED)) return;
    const wasRunning = this.#states.is(...RUNNING);
    // The pause menu stays out of the way when only the question is needed.
    this.#interrupted = wasRunning;
    this.pause();
    const accepted = await this.#dialogs.confirm({
      title: `confirm.${kind}Title`,
      message: `confirm.${kind}Message`,
      accept: `confirm.${kind}Accept`,
    });
    this.#interrupted = false;
    if (accepted) action();
    else if (wasRunning && !document.hidden) this.resume();
    else this.#syncOverlay();
  }

  #leaveToMenu() {
    if (!this.#states.can(GameState.MENU)) return;
    this.#engine.endSession();
    this.#states.transition(GameState.MENU);
  }

  #command(command) {
    if (command === 'escape') this.#escape();
    else if (command === 'pause') this.pause();
    else if (command === 'launch') this.#engine.launch();
    else this.#app.run(command);
  }

  #escape() {
    if (this.#dialogs.isConfirming) this.#dialogs.answer(false);
    else if (this.#states.is(...RUNNING)) this.pause();
    else if (this.#states.is(GameState.PAUSED)) this.resume();
    else this.#app.back();
  }

  /* ---------------- Input and environment ---------------- */

  #bindInput() {
    const steer = (clientX) => {
      const box = this.#canvas.getBoundingClientRect();
      if (!this.#states.is(...RUNNING) || box.width === 0) return;
      const x = ((clientX - box.left) / box.width) * WORLD.width;
      // Higher sensitivity needs less travel to reach the edges.
      const gain = Math.max(1, this.#preferences.get('paddleSensitivity'));
      const center = WORLD.width / 2;
      this.#targetX = clamp(center + (x - center) * gain, 0, WORLD.width);
    };
    const launch = () => {
      if (this.#states.is(GameState.READY)) this.#engine.launch();
    };

    this.#keyboard = new KeyboardController({
      isGameplay: () => this.#states.is(...RUNNING),
      onCommand: (command) => this.#command(command),
      onMove: () => { this.#targetX = null; },
    });
    new MouseController({ surface: this.#screen, stage: this.#stage, onMove: steer, onPress: launch });
    this.#touch = new TouchController({ surface: this.#screen, onMove: steer, onTap: launch });
  }

  #bindEnvironment() {
    // Never keep playing in a tab nobody is looking at.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.pause();
      this.#engine.saveBestScore();
    });
    window.addEventListener('pagehide', () => this.#engine.saveBestScore());
    // Rotating a phone moves the playfield under the finger: pause for fairness.
    window.matchMedia('(orientation: portrait)').addEventListener('change', () => {
      if (this.#coarsePointer.matches && this.#states.is(GameState.PLAYING)) this.pause();
    });
    new ResizeObserver(() => this.resize()).observe(this.#stage);
    // Also covers a change of pixel density, which leaves the layout size alone.
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const box = this.#stage.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    // Leave room for the glowing outline around the playfield.
    const { width, height } = containSize(box.width - 4, box.height - 4, WORLD.width / WORLD.height);
    this.#frame.style.width = `${Math.floor(width)}px`;
    this.#frame.style.height = `${Math.floor(height)}px`;
    this.#renderer.resize(Math.floor(width), Math.floor(height));
    this.#renderer.render(this.#engine);
  }

  /* ---------------- State and rendering ---------------- */

  #onState(state, previous) {
    if (!RUNNING.includes(state)) {
      this.#keyboard.reset();
      this.#touch.reset();
      this.#targetX = null;
    }
    this.#screen.dataset.paused = String(state === GameState.PAUSED);
    this.#audio.setQuiet(state === GameState.PAUSED);
    this.#syncOverlay();
    this.#updateBanner();

    if (RUNNING.includes(state)) {
      // Layout may have just become visible.
      if (!RUNNING.includes(previous)) this.resize();
      this.#hud.update(this.#engine);
      this.#canvas.focus({ preventScroll: true });
    }
  }

  #syncOverlay() {
    const overlay = this.#interrupted ? null : OVERLAY_BY_STATE[this.#states.current] ?? null;
    if (overlay) this.#fillOverlay(overlay);
    this.#dialogs.show(overlay);
  }

  #updateBanner() {
    const banner = this.#screen.querySelector('[data-banner]');
    const visible = this.#states.is(GameState.READY) && this.#engine.active;
    banner.dataset.visible = String(visible);
    if (!visible) return;
    const { level, levelNumber } = this.#engine;
    banner.dataset.intro = String(this.#engine.time === 0);
    const text = (name, value) => { banner.querySelector(`[data-banner-${name}]`).textContent = value; };
    text('level', this.#i18n.t('ready.level', { number: levelNumber }));
    text('name', this.#i18n.t(`levels.${level.id}.name`));
    text('hint', this.#i18n.t(`levels.${level.id}.hint`));
    text('launch', this.#i18n.t(this.#coarsePointer.matches ? 'ready.launchTouch' : 'ready.launchMouse'));
  }

  #fillOverlay(name) {
    const result = this.#engine.lastResult;
    if (name === 'pause' || !result) return;
    const dialog = this.#dialogs.element(name);
    const number = (value) => this.#i18n.formatNumber(value);
    const set = (field, value) => { dialog.querySelector(`[data-result="${field}"]`).textContent = value; };

    if (name === 'complete') {
      dialog.querySelector('[data-result-title]').textContent = this.#i18n.t(result.isFinal ? 'complete.finalTitle' : 'complete.title');
      dialog.querySelector('[data-final-message]').hidden = !result.isFinal;
      dialog.querySelector('[data-action="next-level"]').hidden = result.isFinal;
      dialog.querySelector('[data-action="play-again"]').hidden = !result.isFinal;
      dialog.querySelector('[data-perfect-row]').hidden = !result.perfect;
      dialog.querySelector('[data-perfect-badge]').hidden = !result.perfect;
      set('brickScore', number(result.brickScore));
      set('clearBonus', number(result.bonus.clear));
      set('livesBonus', number(result.bonus.lives));
      set('perfectBonus', number(result.bonus.perfect));
      set('total', number(result.score));
    } else {
      dialog.querySelector('[data-new-best]').hidden = !result.isNewBest;
      set('score', number(result.score));
      set('best', number(result.best));
      set('maxCombo', number(result.maxCombo));
      set('levels', `${result.levelsCompleted}/${this.#engine.levelCount}`);
    }
  }

  /** Re-applies translated text that was written from script. */
  refreshTexts() {
    this.#hud.refresh();
    this.#hud.update(this.#engine);
    this.#updateBanner();
    if (this.#dialogs.current) this.#fillOverlay(this.#dialogs.current);
  }

  /** One animation frame while the game screen is visible. */
  frame(dt) {
    const target = this.#targetX === null ? null
      : clamp(this.#targetX, this.#engine.paddle.width / 2, WORLD.width - this.#engine.paddle.width / 2);
    this.#engine.update(dt, { axis: this.#keyboard.axis, targetX: target });
    // Effects keep playing behind the summaries but freeze with a pause.
    if (!this.#states.is(GameState.PAUSED)) this.#effects.update(dt);
    this.#renderer.render(this.#engine);
    this.#hud.update(this.#engine);
  }
}
