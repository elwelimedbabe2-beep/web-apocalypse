/** Builds a headless game for unit tests: the real engine with seeded chance. */
import { BrickFactory } from '../../js/bricks/brick-factory.js';
import { EventManager } from '../../js/core/event-manager.js';
import { GameEngine } from '../../js/core/game-engine.js';
import { GameState, GameStateMachine } from '../../js/core/game-state.js';
import { LEVELS } from '../../js/levels/level-data.js';
import { LevelManager } from '../../js/systems/level-manager.js';
import { BestScoreStore } from '../../js/systems/scoring-system.js';
import { createStorage } from '../../js/utils/storage-utils.js';

export const IDLE = Object.freeze({ axis: 0, targetX: null });
export const FRAME = 1 / 60;

export function seeded(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A level layout built from rows of brick codes. */
export const level = (layout, extra = {}) => ({ id: 'html', speed: 430, layout, ...extra });

export function createGame({ levels = LEVELS, settings = {}, seed = 7, start = true } = {}) {
  const values = { difficulty: 'normal', ballSpeed: 1, paddleSensitivity: 1, ...settings };
  const preferences = { get: (name) => values[name], values };
  const states = new GameStateMachine();
  const events = new EventManager();
  const log = [];
  const emit = events.emit.bind(events);
  events.emit = (name, payload) => {
    log.push({ name, payload });
    emit(name, payload);
  };
  const bestScore = new BestScoreStore(createStorage(() => null), 'best');
  const engine = new GameEngine({
    states,
    events,
    preferences,
    bestScore,
    random: seeded(seed),
    levels: new LevelManager(levels, new BrickFactory()),
  });
  if (start) {
    engine.startGame();
    states.transition(GameState.READY);
  }

  return {
    engine,
    states,
    events,
    preferences,
    bestScore,
    log,
    count: (name) => log.filter((entry) => entry.name === name).length,
    /** Advances the simulation by whole frames. */
    run(seconds, input = IDLE, frame = FRAME) {
      for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += frame) engine.update(frame, input);
    },
    brickAt: (column, row) => engine.board.at(column, row),
  };
}

/**
 * Plays like an attentive player: keeps the paddle under the lowest falling
 * ball, aiming at the remaining bricks by varying where the ball lands.
 */
export function autopilot(game, { maxSeconds = 600, frame = FRAME } = {}) {
  const { engine, states } = game;
  let elapsed = 0;
  let aim = 0;
  let aimClock = 0;
  while (elapsed < maxSeconds && states.is(GameState.READY, GameState.PLAYING)) {
    if (states.is(GameState.READY)) engine.launch();
    if (engine.scoring.isEnergyFull) engine.purge();
    const falling = engine.balls.filter((ball) => ball.dirY > 0).sort((a, b) => b.y - a.y)[0] ?? engine.balls[0];
    aimClock -= frame;
    if (aimClock <= 0) {
      aimClock = 1.3;
      aim = ((aim + 0.37 + 1) % 1.6) - 0.8;
    }
    const targetX = falling ? falling.x - aim * (engine.paddle.width / 2) : null;
    engine.update(frame, { axis: 0, targetX });
    elapsed += frame;
  }
  return elapsed;
}
