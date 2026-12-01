import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BrickFactory } from '../../js/bricks/brick-factory.js';
import { BRICK_TYPES } from '../../js/bricks/brick-types.js';
import { EventManager } from '../../js/core/event-manager.js';
import { GRID, POWERUPS, WORLD } from '../../js/core/game-config.js';
import { GameState as S } from '../../js/core/game-state.js';
import { LEVELS } from '../../js/levels/level-data.js';
import en from '../../js/localization/en.js';
import { AudioManager } from '../../js/systems/audio-manager.js';
import { EffectsSystem } from '../../js/systems/effects-system.js';
import { LevelManager } from '../../js/systems/level-manager.js';
import { MAX_PARTICLES, ParticleSystem } from '../../js/systems/particle-system.js';
import { EVENT_SOUNDS, SOUNDS } from '../../js/systems/sound-library.js';
import { autopilot, createGame, seeded } from './game-fixture.mjs';

const typesIn = (level) => new Set([...level.layout.join('')].filter((c) => c !== '.')
  .map((code) => Object.keys(BRICK_TYPES).find((type) => BRICK_TYPES[type].code === code.toUpperCase())));

describe('level data', () => {
  it('has at least six levels with names and hints', () => {
    assert.ok(LEVELS.length >= 6);
    for (const level of LEVELS) assert.ok(en.levels[level.id]?.name && en.levels[level.id]?.hint, level.id);
  });

  it('builds every level inside the playfield', () => {
    const manager = new LevelManager(LEVELS, new BrickFactory());
    for (let index = 0; index < manager.count; index += 1) {
      const board = manager.build(index);
      assert.ok(board.bricks.length >= 20);
      for (const brick of board.bricks) {
        assert.ok(brick.x >= 0 && brick.x + brick.width <= WORLD.width);
        assert.ok(brick.y >= GRID.top && brick.y + brick.height < WORLD.height * 0.55, 'leaves room to play');
      }
    }
  });

  it('introduces mechanics progressively and ends with all of them', () => {
    assert.deepEqual([...typesIn(LEVELS[0])], ['html']);
    assert.deepEqual([...typesIn(LEVELS[1])].sort(), ['css', 'html']);
    assert.ok(typesIn(LEVELS[2]).has('javascript'));
    assert.ok(typesIn(LEVELS[3]).has('database'));
    assert.ok(typesIn(LEVELS[4]).has('firewall') && typesIn(LEVELS[4]).has('virus'));
    assert.equal(typesIn(LEVELS[5]).size, 10);
  });

  it('gets faster level after level', () => {
    for (let index = 1; index < LEVELS.length; index += 1) assert.ok(LEVELS[index].speed > LEVELS[index - 1].speed);
  });
});

describe('full campaign', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const seed of [2, 19]) {
      it(`can be completed from level 1 to the end on ${difficulty} (seed ${seed})`, (t) => {
        const game = createGame({ seed, settings: { difficulty } });
        const { engine, states } = game;
        const times = [];
        for (;;) {
          // Unlimited lives: this checks that every level is winnable, not how hard it is.
          engine.lives = 999;
          engine.levelStart.lives = 999;
          const seconds = autopilot(game, { maxSeconds: 900 });
          times.push(Math.round(seconds));
          assert.equal(states.current, S.LEVEL_COMPLETED, `stuck on level ${engine.levelNumber}: ${engine.board.bricks.map((b) => `${b.type}@${b.column},${b.row}`)}`);
          if (engine.lastResult.isFinal) break;
          engine.nextLevel();
        }
        assert.equal(engine.levelsCompleted, LEVELS.length);
        t.diagnostic(`seconds per level: ${times.join(', ')}; lives lost on last: ${999 - engine.lives}`);
      });
    }
  }
});

const preferences = (values = {}) => ({
  values: { effects: true, screenShake: true, muted: false, music: true, masterVolume: 1, sfxVolume: 1, musicVolume: 1, ...values },
  get(name) { return this.values[name]; },
  onChange(listener) { this.listener = listener; },
});

describe('particles and effects', () => {
  it('never exceeds the particle limit and recycles the pool', () => {
    const particles = new ParticleSystem();
    for (let i = 0; i < 5000; i += 1) particles.spawn({ x: 0, y: 0, life: 1 });
    assert.equal(particles.count, MAX_PARTICLES);
    assert.equal(particles.items.length, MAX_PARTICLES);
    particles.update(1.1);
    assert.equal(particles.count, 0);
    assert.equal(new Set(particles.items).size, MAX_PARTICLES, 'no particle object lost or duplicated');
  });

  const factory = new BrickFactory();
  const storm = (events) => {
    for (let i = 0; i < 80; i += 1) {
      const brick = factory.create(Object.keys(BRICK_TYPES)[i % 10], i % 8, i % 6);
      events.emit('brick:destroyed', { brick });
      events.emit('explosion', { x: 100, y: 100, chainDepth: 3 });
      events.emit('electric', { arcs: [{ x1: 0, y1: 0, x2: 50, y2: 50 }] });
      events.emit('score:gain', { x: 10, y: 10, points: 100 });
      events.emit('powerup:collect', { type: Object.keys(POWERUPS)[i % 7] });
    }
    events.emit('purge');
    events.emit('life:lost', {});
    events.emit('level:cleared');
    events.emit('game:over');
  };

  it('stays bounded under a storm and drains completely', () => {
    const events = new EventManager();
    const effects = new EffectsSystem({ events, preferences: preferences(), random: seeded(1) });
    storm(events);
    const lists = ['rings', 'arcs', 'beams', 'texts', 'ghosts', 'flashes'];
    for (const name of lists) assert.ok(effects[name].length <= 28, name);
    assert.ok(effects.particles.count <= MAX_PARTICLES);
    assert.ok(Math.hypot(effects.shake.x, effects.shake.y) <= 20, 'shake stays gentle');
    for (let i = 0; i < 600; i += 1) effects.update(1 / 60);
    assert.equal(effects.particles.count, 0);
    for (const name of lists) assert.equal(effects[name].length, 0, name);
    assert.deepEqual(effects.shake, { x: 0, y: 0 });
  });

  it('keeps only informative cues when heavy effects and shake are off', () => {
    const events = new EventManager();
    const effects = new EffectsSystem({ events, preferences: preferences({ effects: false, screenShake: false }) });
    storm(events);
    effects.update(1 / 60);
    assert.deepEqual([effects.particles.count, effects.rings.length, effects.flashes.length], [0, 0, 0]);
    assert.ok(effects.arcs.length > 0 && effects.texts.length > 0 && effects.ghosts.length > 0);
    assert.deepEqual(effects.shake, { x: 0, y: 0 });
  });

  it('clears when a level is loaded', () => {
    const events = new EventManager();
    const effects = new EffectsSystem({ events, preferences: preferences() });
    storm(events);
    events.emit('level:loaded');
    assert.equal(effects.particles.count + effects.texts.length + effects.rings.length, 0);
  });
});

/** Minimal stand-in for the Web Audio API that records what gets scheduled. */
function fakeAudioContext() {
  const param = () => ({
    value: 0,
    setValueAtTime(value) { assert.ok(Number.isFinite(value) && value > 0); },
    exponentialRampToValueAtTime(value) { assert.ok(value > 0, 'exponential ramps need positive targets'); },
    setTargetAtTime(value) { this.value = value; },
  });
  const context = {
    state: 'running', currentTime: 0, sampleRate: 8000, destination: {}, sources: 0, gains: [],
    node: () => ({ connect() {}, disconnect() {} }),
    createGain() { const node = { ...this.node(), gain: param() }; this.gains.push(node); return node; },
    createDynamicsCompressor() { return this.node(); },
    createBiquadFilter() { return { ...this.node(), frequency: param() }; },
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length) }),
    createOscillator() { this.sources += 1; return { ...this.node(), frequency: param(), start() {}, stop() {} }; },
    createBufferSource() { this.sources += 1; return { ...this.node(), start() {}, stop() {} }; },
    resume: async () => { context.state = 'running'; },
    suspend: async () => { context.state = 'suspended'; },
  };
  return context;
}

describe('audio', () => {
  it('creates nothing before the first player gesture', () => {
    let created = 0;
    const audio = new AudioManager({ preferences: preferences(), createContext: () => { created += 1; return fakeAudioContext(); } });
    assert.equal(audio.play('click'), false);
    audio.update();
    assert.equal(created, 0);
    audio.unlock();
    audio.unlock();
    assert.equal(created, 1);
    assert.equal(audio.play('click'), true);
  });

  it('has a valid recipe for every sound and event', () => {
    for (const [event, sound] of Object.entries(EVENT_SOUNDS)) assert.ok(SOUNDS[sound], event);
    const context = fakeAudioContext();
    const audio = new AudioManager({ preferences: preferences(), createContext: () => context });
    audio.unlock();
    for (const name of Object.keys(SOUNDS)) {
      context.currentTime += 5;
      assert.equal(audio.play(name), true, name);
    }
  });

  it('rate-limits repeats during chain reactions', () => {
    const context = fakeAudioContext();
    const events = new EventManager();
    const audio = new AudioManager({ preferences: preferences(), events, createContext: () => context });
    audio.unlock();
    for (let i = 0; i < 100; i += 1) events.emit('explosion', {});
    assert.equal(audio.played.explosion, 1);
  });

  it('honours mute, volumes and the music switch', () => {
    const prefs = preferences();
    const context = fakeAudioContext();
    const audio = new AudioManager({ preferences: prefs, createContext: () => context });
    audio.unlock();
    const [master, sfx, music] = context.gains.slice(0, 3);
    Object.assign(prefs.values, { masterVolume: 0.5, sfxVolume: 0.25, musicVolume: 0.8 });
    prefs.listener();
    assert.deepEqual([master.gain.value, sfx.gain.value], [0.5, 0.25]);
    const loud = music.gain.value;
    audio.setQuiet(true);
    assert.ok(music.gain.value < loud);
    prefs.values.muted = true;
    prefs.listener();
    assert.equal(master.gain.value, 0);
    assert.equal(audio.play('click'), false);
    const scheduled = context.sources;
    audio.update();
    assert.equal(context.sources, scheduled, 'no music while muted');
    prefs.values.muted = false;
    prefs.values.music = false;
    prefs.listener();
    audio.update();
    assert.equal(context.sources, scheduled);
    assert.equal(music.gain.value, 0);
  });

  it('schedules music ahead without piling up after a stall', () => {
    const context = fakeAudioContext();
    const audio = new AudioManager({ preferences: preferences(), createContext: () => context });
    audio.unlock();
    audio.update();
    const first = context.sources;
    assert.ok(first > 0);
    audio.update();
    assert.equal(context.sources, first, 'already scheduled far enough');
    context.currentTime = 120;
    audio.update();
    assert.ok(context.sources - first <= 6, 'no catch-up burst');
  });

  it('survives a browser without Web Audio', () => {
    const warn = console.warn;
    console.warn = () => {};
    const audio = new AudioManager({ preferences: preferences(), createContext: () => { throw new Error('nope'); } });
    audio.unlock();
    assert.equal(audio.play('click'), false);
    audio.update();
    console.warn = warn;
  });
});
