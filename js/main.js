/** Composition root: builds the modules and wires them together. */
import { BrickFactory } from './bricks/brick-factory.js';
import { BRICK_TYPES } from './bricks/brick-types.js';
import { AppController } from './core/app-controller.js';
import { EventManager } from './core/event-manager.js';
import { APP_VERSION, POWERUPS, STORAGE_KEYS } from './core/game-config.js';
import { GameEngine } from './core/game-engine.js';
import { GameLoop } from './core/game-loop.js';
import { GameState, GameStateMachine } from './core/game-state.js';
import { LEVELS } from './levels/level-data.js';
import ar from './localization/ar.js';
import en from './localization/en.js';
import fr from './localization/fr.js';
import { I18n } from './localization/i18n.js';
import { GameRenderer } from './rendering/game-renderer.js';
import { MenuBackground } from './rendering/menu-background.js';
import { createMediaQuery, detectLanguage, detectTheme } from './settings/device-detection.js';
import { PreferencesManager } from './settings/preferences-manager.js';
import { ThemeManager } from './settings/theme-manager.js';
import { AudioManager } from './systems/audio-manager.js';
import { EffectsSystem } from './systems/effects-system.js';
import { LevelManager } from './systems/level-manager.js';
import { BestScoreStore } from './systems/scoring-system.js';
import { mountBrickCodex, mountPowerUpCodex } from './ui/codex-controller.js';
import { DialogManager } from './ui/dialog-manager.js';
import { GameController } from './ui/game-controller.js';
import { GameHud } from './ui/game-hud.js';
import { mountLogos } from './ui/logo.js';
import { MenuController } from './ui/menu-controller.js';
import { NotificationManager } from './ui/notification-manager.js';
import { ScreenManager } from './ui/screen-manager.js';
import { SettingsController } from './ui/settings-controller.js';
import { createStorage } from './utils/storage-utils.js';

const dictionaries = { ar, fr, en };

/**
 * A window opened by start.command or start.bat keeps this request open. The
 * local server stops once no window holds one, meaning the game was closed.
 */
function keepLauncherServerAlive() {
  let link;
  const connect = () => {
    let failures = 0;
    link = new EventSource('__alive');
    link.addEventListener('open', () => { failures = 0; });
    link.addEventListener('error', () => {
      // The browser retries by itself; give up once the server is really gone.
      failures += 1;
      if (failures >= 3) link.close();
    });
  };
  // A page the browser keeps in its back/forward cache would hold the request.
  window.addEventListener('pagehide', () => link.close());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) connect();
  });
  connect();
}

function boot() {
  const root = document.documentElement;
  const storage = createStorage();
  const darkQuery = createMediaQuery('(prefers-color-scheme: dark)');
  const motionQuery = createMediaQuery('(prefers-reduced-motion: reduce)');
  const isMotionReduced = () => motionQuery?.matches ?? false;

  const preferences = new PreferencesManager({
    storage,
    key: STORAGE_KEYS.preferences,
    device: {
      language: () => detectLanguage(),
      theme: () => detectTheme(darkQuery),
      reducedMotion: isMotionReduced,
    },
  });
  const i18n = new I18n(dictionaries);
  const theme = new ThemeManager({
    preferences,
    root,
    metaThemeColor: document.querySelector('meta[name="theme-color"]'),
    darkQuery,
  });
  const states = new GameStateMachine();
  const screens = new ScreenManager(document.getElementById('app'));

  mountLogos(document.body);
  theme.apply();
  const background = new MenuBackground(document.getElementById('backdrop-canvas'));

  mountBrickCodex(document.querySelector('[data-brick-codex]'), {
    types: BRICK_TYPES,
    factory: new BrickFactory(),
  });

  mountPowerUpCodex(document.querySelector('[data-powerup-codex]'), POWERUPS);

  const events = new EventManager();
  const bestScore = new BestScoreStore(storage, STORAGE_KEYS.bestScore);
  const engine = new GameEngine({
    states,
    events,
    preferences,
    bestScore,
    levels: new LevelManager(LEVELS, new BrickFactory()),
  });

  const effects = new EffectsSystem({ events, preferences });
  const audio = new AudioManager({ preferences, events });
  const gameScreen = screens.element('game');
  const renderer = new GameRenderer(gameScreen.querySelector('canvas'), effects);
  renderer.refreshColors();
  theme.onApply(() => {
    background.refreshColors();
    background.render();
    renderer.refreshColors();
    renderer.render(engine);
  });

  const menu = new MenuController({
    root: document.body,
    i18n,
    version: APP_VERSION,
    getBestScore: () => bestScore.get(),
  });
  const settings = new SettingsController({
    root: document.body,
    preferences,
    i18n,
    dictionaries,
    isStoragePersistent: storage.isPersistent,
  });

  const app = new AppController({ states, screens });
  app.register('reset-device', () => preferences.clear('language', 'theme'));
  // The app controller must observe state changes first: it reveals screens.
  app.start(document.body);

  const game = new GameController({
    app,
    states,
    engine,
    renderer,
    effects,
    audio,
    events,
    i18n,
    preferences,
    screen: gameScreen,
    hud: new GameHud(gameScreen, i18n),
    dialogs: new DialogManager(document.body, i18n),
    notifications: new NotificationManager({
      praiseRoot: gameScreen.querySelector('[data-praise]'),
      toastRoot: gameScreen.querySelector('[data-toasts]'),
      i18n,
      events,
    }),
  });

  function applyLanguage() {
    i18n.setLanguage(preferences.get('language'));
    root.lang = i18n.language;
    root.dir = i18n.direction;
    i18n.translate(document.body);
    menu.refresh();
    settings.render();
    game.refreshTexts();
  }

  function applyMotionPreference() {
    for (const note of document.querySelectorAll('[data-reduced-motion-note]')) {
      note.hidden = !isMotionReduced();
    }
    preferences.deviceChanged('screenShake');
    preferences.deviceChanged('effects');
  }

  preferences.onChange((name) => {
    if (name === 'language') applyLanguage();
  });
  states.onChange((state) => {
    if (state === GameState.MENU) menu.refresh();
  });
  motionQuery?.addEventListener?.('change', applyMotionPreference);
  window.addEventListener('languagechange', () => preferences.deviceChanged('language'));
  applyLanguage();
  applyMotionPreference();

  // Browsers allow sound only after the player interacts with the page.
  // Escape and the start of a touch do not count as an activation.
  for (const gesture of ['mousedown', 'pointerup', 'touchend', 'keydown']) {
    window.addEventListener(gesture, (event) => {
      if (event.key !== 'Escape') audio.unlock();
    }, { capture: true, passive: true });
  }
  document.addEventListener('click', (event) => {
    if (event.target.closest('button, input')) audio.play('click');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else audio.resume();
  });

  window.addEventListener('resize', () => {
    background.resize();
    background.render();
  });

  background.render();
  const loop = new GameLoop((dt) => {
    audio.update();
    if (document.body.dataset.view === 'game') {
      game.frame(dt);
    } else if (!isMotionReduced()) {
      background.update(dt);
      background.render();
    }
  });
  loop.start();

  // Home-screen install and offline play; browsers allow this on HTTPS and localhost only.
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((error) => console.warn('Offline mode unavailable', error));
  }

  if (new URLSearchParams(location.search).has('launcher')) keepLauncherServerAlive();

  // "?debug" exposes the live objects for automated tests and balancing.
  if (new URLSearchParams(location.search).has('debug')) {
    window.__apocalypse = {
      states, engine, events, preferences, loop, renderer, game, effects, audio,
    };
  }
  root.dataset.ready = 'true';
}

boot();
