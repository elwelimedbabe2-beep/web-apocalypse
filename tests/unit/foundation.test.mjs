import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameLoop } from '../../js/core/game-loop.js';
import { GameState as S, GameStateMachine } from '../../js/core/game-state.js';
import { detectLanguage, detectTheme } from '../../js/settings/device-detection.js';
import { PreferencesManager } from '../../js/settings/preferences-manager.js';
import { createStorage } from '../../js/utils/storage-utils.js';

function memoryBackend(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const device = (overrides = {}) => ({
  language: () => 'en', theme: () => 'dark', reducedMotion: () => false, ...overrides,
});

describe('device detection', () => {
  const cases = [
    [['ar-SA', 'en'], 'ar'], [['ar'], 'ar'], [['fr-CA'], 'fr'], [['en-US'], 'en'],
    [['es-ES', 'fr'], 'en'], [['de'], 'en'], [[], 'en'],
  ];
  for (const [languages, expected] of cases) {
    it(`maps ${languages.join(',') || 'nothing'} to ${expected}`, () => {
      assert.equal(detectLanguage({ languages }), expected);
    });
  }

  it('uses navigator.language when the list is missing', () => {
    assert.equal(detectLanguage({ language: 'fr-FR' }), 'fr');
    assert.equal(detectLanguage(undefined), 'en');
  });

  it('reads the theme from the media query and defaults to dark', () => {
    assert.equal(detectTheme({ matches: true }), 'dark');
    assert.equal(detectTheme({ matches: false }), 'light');
    assert.equal(detectTheme(null), 'dark');
  });
});

describe('storage', () => {
  it('survives a missing backend', () => {
    const storage = createStorage(() => { throw new Error('SecurityError'); });
    assert.equal(storage.isPersistent, false);
    storage.write('a', 5);
    assert.equal(storage.read('a'), 5);
    storage.remove('a');
    assert.equal(storage.read('a', 'none'), 'none');
  });

  it('survives a full backend and corrupt data', () => {
    const backend = memoryBackend({ broken: '{nope' });
    const storage = createStorage(() => backend);
    assert.equal(storage.read('broken', 7), 7);
    backend.setItem = () => { throw new Error('QuotaExceededError'); };
    assert.equal(storage.write('b', 1), false);
    assert.equal(storage.read('b'), 1);
  });
});

describe('preferences', () => {
  it('follows the device until the player chooses', () => {
    let theme = 'dark';
    const backend = memoryBackend();
    const preferences = new PreferencesManager({
      storage: createStorage(() => backend), key: 'p', device: device({ theme: () => theme }),
    });
    const seen = [];
    preferences.onChange((name, value) => seen.push([name, value]));

    theme = 'light';
    preferences.deviceChanged('theme');
    assert.deepEqual(seen.at(-1), ['theme', 'light']);

    preferences.set('theme', 'dark');
    seen.length = 0;
    preferences.deviceChanged('theme');
    assert.equal(seen.length, 0, 'a manual choice must not be overridden');
    assert.equal(preferences.get('theme'), 'dark');
    assert.deepEqual(JSON.parse(backend.getItem('p')), { theme: 'dark' });
  });

  it('restores choices and rejects invalid values', () => {
    const backend = memoryBackend({ p: JSON.stringify({ language: 'ar', ballSpeed: 99, muted: 'yes', theme: 'blue' }) });
    const preferences = new PreferencesManager({ storage: createStorage(() => backend), key: 'p', device: device() });
    assert.equal(preferences.get('language'), 'ar');
    assert.equal(preferences.get('ballSpeed'), 1);
    assert.equal(preferences.get('muted'), false);
    assert.equal(preferences.get('theme'), 'dark');
    assert.equal(preferences.set('difficulty', 'insane'), false);
    preferences.clear('language');
    assert.equal(preferences.get('language'), 'en');
  });

  it('tolerates a stored value that is not an object', () => {
    const backend = memoryBackend({ p: 'null' });
    const preferences = new PreferencesManager({ storage: createStorage(() => backend), key: 'p', device: device() });
    assert.equal(preferences.get('masterVolume'), 0.8);
  });

  it('turns motion effects off by default under reduced motion, but honours a choice', () => {
    const preferences = new PreferencesManager({
      storage: createStorage(() => memoryBackend()), key: 'p', device: device({ reducedMotion: () => true }),
    });
    assert.equal(preferences.get('screenShake'), false);
    assert.equal(preferences.get('effects'), false);
    preferences.set('effects', true);
    assert.equal(preferences.get('effects'), true);
  });
});

describe('game state machine', () => {
  it('rejects invalid transitions', () => {
    const states = new GameStateMachine();
    assert.equal(states.transition(S.PLAYING), false);
    assert.equal(states.transition(S.GAME_OVER), false);
    assert.equal(states.current, S.MENU);
  });

  it('resumes exactly where the game was paused, even after settings', () => {
    const states = new GameStateMachine();
    states.transition(S.READY);
    states.transition(S.PAUSED);
    assert.equal(states.can(S.PLAYING), false, 'a pause taken before launch cannot resume as playing');
    assert.equal(states.transition(S.SETTINGS), true);
    assert.equal(states.can(S.MENU), false);
    states.transition(S.PAUSED);
    assert.equal(states.resumeState, S.READY);
    assert.equal(states.transition(S.READY), true);
  });

  it('returns from settings to the menu when opened there', () => {
    const states = new GameStateMachine();
    states.transition(S.SETTINGS);
    assert.equal(states.can(S.PAUSED), false);
    assert.equal(states.transition(S.MENU), true);
  });
});

describe('game loop', () => {
  function fakeFrames() {
    const queue = new Map();
    let id = 0;
    return {
      queue,
      requestFrame: (callback) => { id += 1; queue.set(id, callback); return id; },
      cancelFrame: (handle) => queue.delete(handle),
      run(time) { const callbacks = [...queue.values()]; queue.clear(); callbacks.forEach((callback) => callback(time)); },
    };
  }

  it('never runs two loops and caps long frames', () => {
    const frames = fakeFrames();
    const deltas = [];
    const loop = new GameLoop((dt) => deltas.push(dt), frames);
    assert.equal(loop.start(), true);
    assert.equal(loop.start(), false);
    frames.run(1000);
    frames.run(1016);
    frames.run(9000);
    assert.equal(frames.queue.size, 1);
    assert.deepEqual(deltas, [0, 0.016, 0.05]);
    loop.stop();
    assert.equal(frames.queue.size, 0);
  });
});
