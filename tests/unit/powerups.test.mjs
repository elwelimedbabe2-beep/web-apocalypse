import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BALL, CAPSULE, PADDLE, POWERUPS, SCORING, SHIELD_Y, WORLD } from '../../js/core/game-config.js';
import { GameState as S } from '../../js/core/game-state.js';
import { pickWeighted } from '../../js/systems/power-up-system.js';
import { createGame, FRAME, IDLE, level, seeded } from './game-fixture.mjs';

const REWARDS = ['multiball', 'mega', 'wide', 'laser', 'slow', 'shield'];

function playing(layout = ['D.D.D.D.'], options = {}) {
  const game = createGame({ levels: [level(layout)], ...options });
  game.engine.launch();
  const { engine } = game;
  game.activate = (type) => engine.powerUps.activate(type, engine);
  /** Keeps every ball in open space so only the effect under test acts. */
  game.tick = (seconds, input = IDLE) => {
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += FRAME) {
      for (const ball of engine.balls) Object.assign(ball, { x: 200, y: 700, dirX: 0.6, dirY: -0.8, timeSinceBrick: 0 });
      engine.update(FRAME, input);
    }
  };
  return game;
}

describe('capsules', () => {
  for (const type of Object.keys(POWERUPS)) {
    it(`${type} is picked up when it meets the paddle`, () => {
      const game = playing();
      const { powerUps, paddle } = game.engine;
      powerUps.spawn(type, paddle.x, paddle.y - 80);
      game.tick(0.8);
      assert.equal(game.count('powerup:collect'), 1);
      assert.equal(powerUps.capsules.length, 0);
      assert.equal(powerUps.isActive(type), type !== 'multiball');
    });
  }

  it('disappears when missed', () => {
    const game = playing();
    game.engine.powerUps.spawn('wide', 40, 700);
    game.tick(2.5, { axis: 0, targetX: 600 });
    assert.equal(game.count('powerup:collect'), 0);
    assert.equal(game.engine.powerUps.capsules.length, 0);
  });

  it('always drops from a carrier brick', () => {
    const game = playing(['h......D']);
    game.engine.damage.damage(game.brickAt(0, 0), { source: 'ball', amount: 1 });
    assert.equal(game.engine.powerUps.capsules.length, 1);
    assert.ok(REWARDS.includes(game.engine.powerUps.capsules[0].type));
  });

  it('limits falling rewards and guarantees drops after bad luck', () => {
    const layout = Array.from({ length: 6 }, () => 'DDDDDDDD');
    const unlucky = createGame({ levels: [level(layout)] });
    const { engine } = unlucky;
    engine.launch();
    let destroyed = 0;
    let longestWait = 0;
    for (const brick of [...engine.board.bricks]) {
      engine.damage.damage(brick, { source: 'ball', amount: 9 });
      destroyed += 1;
      assert.ok(engine.powerUps.capsules.length <= CAPSULE.maxFalling);
      if (engine.powerUps.capsules.length) {
        engine.powerUps.capsules = [];
        destroyed = 0;
      }
      longestWait = Math.max(longestWait, destroyed);
    }
    assert.ok(longestWait < CAPSULE.pityBricks, `waited ${longestWait}`);
  });

  it('never drops malware as a reward and respects weights', () => {
    const random = seeded(5);
    const seen = new Set(Array.from({ length: 600 }, () => pickWeighted(random)));
    assert.deepEqual([...seen].sort(), [...REWARDS].sort());
  });
});

describe('timed effects', () => {
  for (const type of ['mega', 'wide', 'laser', 'slow', 'shield', 'malware']) {
    it(`${type} expires after its duration and refreshes without stacking`, () => {
      const game = playing(['DDDDDDDD'], {});
      const { powerUps } = game.engine;
      const { duration } = POWERUPS[type];
      game.engine.board.bricks.forEach((brick) => { brick.health = 999; });
      game.activate(type);
      game.tick(duration - 1);
      game.activate(type);
      assert.ok(Math.abs(powerUps.remaining(type) - duration) < 1e-9);
      assert.equal(powerUps.active.length, 1);
      game.tick(duration + 0.1);
      assert.equal(powerUps.isActive(type), false);
      assert.equal(game.count('powerup:expire'), 1);
    });
  }

  it('freezes during pause and resumes with the same time left', () => {
    const game = playing();
    game.activate('wide');
    game.tick(3);
    const left = game.engine.powerUps.remaining('wide');
    game.engine.powerUps.spawn('slow', 100, 300);
    game.states.transition(S.PAUSED);
    game.run(60);
    assert.equal(game.engine.powerUps.remaining('wide'), left);
    assert.equal(game.engine.powerUps.capsules[0].y, 300);
    game.states.transition(S.PLAYING);
    game.tick(0.1);
    assert.ok(game.engine.powerUps.remaining('wide') < left);
  });

  it('are all removed by losing a life and by restarting', () => {
    for (const end of ['life', 'restart']) {
      const game = playing();
      for (const type of ['multiball', 'mega', 'wide', 'laser', 'slow']) game.activate(type);
      game.engine.powerUps.spawn('shield', 100, 100);
      game.tick(0.5);
      assert.ok(game.engine.balls.length > 1 && game.engine.powerUps.shots.length > 0);
      if (end === 'life') {
        for (const ball of game.engine.balls) Object.assign(ball, { x: 30, y: WORLD.height + 40, dirY: 1 });
        game.engine.paddle.x = 600;
        game.run(0.1);
      } else {
        game.states.transition(S.PAUSED);
        game.engine.restartLevel();
      }
      const { powerUps } = game.engine;
      assert.deepEqual([powerUps.active.length, powerUps.capsules.length, powerUps.shots.length, game.engine.balls.length], [0, 0, 0, 1], end);
      assert.equal(game.engine.paddle.targetWidth, PADDLE.width);
    }
  });
});

describe('multi-ball', () => {
  it('splits each ball into three, up to the limit', () => {
    const game = playing();
    game.activate('multiball');
    assert.equal(game.engine.balls.length, 3);
    game.activate('multiball');
    game.activate('multiball');
    assert.equal(game.engine.balls.length, BALL.maxCount);
    assert.equal(new Set(game.engine.balls.slice(0, 3).map((ball) => ball.dirX.toFixed(3))).size, 3);
  });

  it('only costs a life when the last ball falls', () => {
    const game = playing();
    game.activate('multiball');
    const drop = (ball) => Object.assign(ball, { x: 30, y: WORLD.height + 40, dirX: 0, dirY: 1 });
    game.engine.paddle.x = 600;
    drop(game.engine.balls[0]);
    drop(game.engine.balls[1]);
    game.run(0.05, { axis: 0, targetX: 600 });
    assert.deepEqual([game.engine.balls.length, game.engine.lives, game.states.current], [1, 3, S.PLAYING]);
    drop(game.engine.balls[0]);
    game.run(0.05, { axis: 0, targetX: 600 });
    assert.deepEqual([game.engine.balls.length, game.engine.lives, game.states.current], [1, 2, S.READY]);
  });
});

describe('mega ball', () => {
  const column = ['D.......', 'D.......', 'D.......', '.......H'];
  const shootUp = (game) => {
    const ball = game.engine.balls[0];
    Object.assign(ball, { x: game.brickAt(0, 2).centerX, y: 400 });
    ball.setDirection(0, -1);
    return ball;
  };

  it('ploughs through several bricks without bouncing', () => {
    const game = playing(column);
    game.activate('mega');
    const ball = shootUp(game);
    game.run(0.8);
    assert.equal(game.engine.board.bricks.length, 1);
    assert.ok(ball.dirY < 0 || ball.y < 60, 'kept going to the ceiling');
    assert.equal(ball.radius, BALL.megaRadius);
  });

  it('bounces off a shield while breaking it', () => {
    const game = playing(['F......H']);
    game.activate('mega');
    const ball = game.engine.balls[0];
    Object.assign(ball, { x: game.brickAt(0, 0).centerX, y: 200 });
    ball.setDirection(0, -1);
    game.run(0.25);
    assert.ok(ball.dirY > 0);
    assert.equal(game.brickAt(0, 0).ability('shield').charges, 0);
  });

  it('returns to normal size and bouncing afterwards', () => {
    const game = playing(column);
    game.activate('mega');
    game.tick(POWERUPS.mega.duration + 0.2);
    assert.equal(game.engine.balls[0].radius, BALL.radius);
    const ball = shootUp(game);
    game.run(0.55);
    assert.equal(game.brickAt(0, 2).health, 3);
    assert.ok(ball.dirY > 0);
  });
});

describe('paddle effects', () => {
  it('widens smoothly and stays inside the walls', () => {
    const game = playing();
    game.tick(1, { axis: 1, targetX: null });
    game.activate('wide');
    game.tick(FRAME, { axis: 1, targetX: null });
    assert.ok(game.engine.paddle.width < PADDLE.width * 1.2, 'no sudden jump');
    game.tick(1, { axis: 1, targetX: null });
    assert.ok(Math.abs(game.engine.paddle.width - PADDLE.width * 1.5) < 1);
    assert.ok(game.engine.paddle.right <= WORLD.width + 1e-6);
  });

  it('lets wide and malware cancel each other', () => {
    const game = playing();
    game.activate('wide');
    game.activate('malware');
    assert.deepEqual([game.engine.powerUps.isActive('wide'), game.engine.powerUps.paddleFactor], [false, POWERUPS.malware.widthFactor]);
    game.activate('wide');
    assert.deepEqual([game.engine.powerUps.isActive('malware'), game.engine.powerUps.paddleFactor], [false, 1.5]);
  });

  it('receives one malware at a time from viruses', () => {
    const game = playing(['VVVV...D']);
    for (let i = 0; i < 4; i += 1) game.events.emit('virus:attack', { x: 100, y: 100 });
    assert.equal(game.engine.powerUps.capsules.filter((capsule) => capsule.hazard).length, 1);
  });
});

describe('laser', () => {
  it('fires pairs that damage the first brick in their path', () => {
    const game = playing(['D.......', 'D.......']);
    game.activate('laser');
    game.engine.paddle.x = 80;
    game.tick(1.2, { axis: 0, targetX: 80 });
    assert.ok(game.count('laser:fire') >= 3);
    assert.ok(game.brickAt(0, 1) === null || game.brickAt(0, 1).health < 4);
    assert.equal(game.brickAt(0, 0)?.health ?? 4, 4, 'the front brick takes the hits first');
  });

  /** Puts the left emitter under the brick in column 3. */
  const aimAtColumn3 = (game) => {
    const x = game.brickAt(3, 0).centerX + PADDLE.width / 2 - 12;
    game.engine.paddle.x = x;
    return { axis: 0, targetX: x };
  };

  it('spends beams on a shield before damaging the brick', () => {
    const game = playing(['...F...H']);
    const input = aimAtColumn3(game);
    game.activate('laser');
    game.tick(0.7, input);
    assert.ok(game.count('shield:hit') >= 1);
    assert.equal(game.count('brick:destroyed'), 0, 'two beams only remove the shield');
    game.tick(1, input);
    assert.equal(game.brickAt(3, 0), null);
  });

  it('passes through a hidden brick', () => {
    const game = playing(['...I...H']);
    const brick = game.brickAt(3, 0);
    while (brick.visibility > 0) game.tick(FRAME);
    const input = aimAtColumn3(game);
    game.activate('laser');
    game.tick(1, input);
    assert.equal(brick.alive, true);
  });

  it('never accumulates shots', () => {
    const game = playing(['.......D']);
    for (let i = 0; i < 40; i += 1) {
      game.activate('laser');
      game.tick(0.5, { axis: -1, targetX: null });
      assert.ok(game.engine.powerUps.shots.length <= 24);
    }
  });
});

describe('slow motion and shield', () => {
  it('slows every ball and restores the speed', () => {
    const game = playing();
    const normal = game.engine.ballSpeed;
    game.activate('slow');
    assert.ok(Math.abs(game.engine.ballSpeed - normal * 0.65) < 1e-9);
    game.tick(POWERUPS.slow.duration + 0.1);
    assert.ok(game.engine.ballSpeed >= normal);
  });

  it('saves exactly one falling ball', () => {
    const game = playing();
    game.activate('shield');
    const ball = game.engine.balls[0];
    Object.assign(ball, { x: 40, y: SHIELD_Y - 40 });
    ball.setDirection(0.1, 1);
    game.run(0.2, { axis: 0, targetX: 600 });
    assert.deepEqual([game.count('shield:save'), ball.dirY < 0, game.engine.lives], [1, true, 3]);
    assert.equal(game.engine.powerUps.isActive('shield'), false);
    Object.assign(ball, { x: 40, y: SHIELD_Y - 40 });
    ball.setDirection(0.1, 1);
    game.engine.paddle.x = 600;
    game.run(0.4, { axis: 0, targetX: 600 });
    assert.equal(game.engine.lives, 2);
  });
});

describe('scoring, combo and energy', () => {
  const field = () => playing(Array.from({ length: 4 }, () => 'HHHHHHHH'));
  const destroy = (game, count) => {
    for (const brick of game.engine.board.bricks.slice(0, count)) {
      game.engine.damage.damage(brick, { source: 'ball', amount: 9 });
    }
  };

  it('multiplies points as the combo grows, with a ceiling', () => {
    const game = field();
    destroy(game, 4);
    assert.equal(game.engine.scoring.score, 400);
    destroy(game, 1);
    assert.deepEqual([game.engine.scoring.combo, game.engine.scoring.multiplier, game.engine.scoring.score], [5, 1.5, 550]);
    destroy(game, 26);
    assert.equal(game.engine.scoring.multiplier, SCORING.maxMultiplier);
  });

  it('announces milestones', () => {
    const game = field();
    destroy(game, 20);
    const praise = game.log.filter((entry) => entry.name === 'praise').map((entry) => entry.payload.key);
    assert.deepEqual(praise, ['nice', 'combo', 'great', 'amazing', 'combo', 'critical']);
  });

  it('drops the combo after the time window but remembers the best', () => {
    const game = field();
    destroy(game, 6);
    game.tick(SCORING.comboWindow - 0.2);
    assert.equal(game.engine.scoring.combo, 6);
    game.tick(0.4);
    assert.equal(game.engine.scoring.combo, 0);
    assert.equal(game.engine.scoring.maxCombo, 6);
  });

  it('rewards special bricks and difficulty', () => {
    const normal = playing(['DF.....H']);
    normal.engine.damage.damage(normal.brickAt(0, 0), { source: 'ball', amount: 9 });
    assert.equal(normal.engine.scoring.score, 500);
    const hard = playing(['DF.....H'], { settings: { difficulty: 'hard' } });
    hard.engine.damage.damage(hard.brickAt(0, 0), { source: 'ball', amount: 9 });
    assert.equal(hard.engine.scoring.score, 625);
  });

  it('grants the perfect bonus only without a lost life', () => {
    for (const lose of [false, true]) {
      const game = playing(['H.......']);
      if (lose) {
        Object.assign(game.engine.balls[0], { x: 600, y: WORLD.height + 40, dirY: 1 });
        game.run(0.05);
        game.engine.launch();
      }
      destroy(game, 1);
      game.tick(2);
      assert.equal(game.states.current, S.LEVEL_COMPLETED);
      assert.equal(game.engine.lastResult.perfect, !lose);
      assert.equal(game.engine.lastResult.bonus.perfect, lose ? 0 : SCORING.perfectBonus);
      assert.equal(game.engine.lastResult.bonus.lives, SCORING.lifeBonus * (lose ? 2 : 3));
    }
  });

  it('saves the best score and keeps it across runs', () => {
    const game = field();
    destroy(game, 3);
    game.engine.endSession();
    assert.equal(game.bestScore.get(), 300);
    game.engine.startGame();
    assert.equal(game.engine.bestAtStart, 300);
    assert.equal(game.bestScore.submit(100), false);
    assert.equal(game.bestScore.get(), 300);
  });

  it('charges energy and spends it on a System Purge', () => {
    const game = playing(Array.from({ length: 6 }, () => 'DDDDDDDD'));
    assert.equal(game.engine.purge(), false);
    game.engine.scoring.energy = SCORING.energyMax - 1;
    game.engine.damage.damage(game.brickAt(0, 5), { source: 'ball', amount: 9 });
    assert.equal(game.engine.scoring.isEnergyFull, true);
    assert.equal(game.count('energy:full'), 1);
    assert.equal(game.engine.purge(), true);
    assert.equal(game.engine.scoring.energy, 0);
    game.tick(1);
    assert.ok(game.engine.board.bricks.every((brick) => brick.health === 3));
  });

  it('cannot purge while paused or before launch', () => {
    const game = createGame({ levels: [level(['DDDDDDDD'])] });
    game.engine.scoring.energy = SCORING.energyMax;
    assert.equal(game.engine.purge(), false);
    game.engine.launch();
    game.states.transition(S.PAUSED);
    assert.equal(game.engine.purge(), false);
    assert.equal(game.engine.scoring.isEnergyFull, true);
  });

  it('does not recharge energy from the purge itself', () => {
    const game = playing(['HHHHHHHH', '.......D']);
    game.engine.scoring.energy = SCORING.energyMax;
    game.engine.purge();
    game.tick(0.5);
    assert.equal(game.engine.scoring.energy, SCORING.energyPerHit, 'only the non-lethal hit counts');
  });
});

describe('chaos', () => {
  it('stays consistent with every effect and reaction at once', () => {
    const layout = ['XEXEXEXE', 'JDFVRICH', 'XXXXXXXX', 'hchchchc', 'EVEIRFJD'];
    for (let seed = 1; seed <= 12; seed += 1) {
      const game = createGame({ levels: [level(layout)], seed });
      const { engine, states } = game;
      const random = seeded(seed * 31);
      for (let frame = 0; frame < 5000 && states.is(S.READY, S.PLAYING); frame += 1) {
        if (states.is(S.READY)) engine.launch();
        if (frame % 90 === 0) engine.powerUps.activate(REWARDS[Math.floor(random() * 6)], engine);
        if (frame % 200 === 0) { engine.scoring.energy = SCORING.energyMax; engine.purge(); }
        const ball = engine.balls[0];
        engine.update(FRAME + random() * 0.03, { axis: 0, targetX: ball ? ball.x + (random() - 0.5) * 90 : null });
        for (const item of engine.balls) {
          assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y), 'finite ball');
          assert.ok(item.x >= 0 && item.x <= WORLD.width && item.y >= 0, `ball escaped ${item.x},${item.y}`);
          assert.ok(Math.abs(Math.hypot(item.dirX, item.dirY) - 1) < 1e-9);
        }
        assert.ok(engine.balls.length <= BALL.maxCount);
        assert.ok(engine.damage.pendingCount <= 256);
        assert.ok(Number.isFinite(engine.scoring.score));
      }
    }
  });
});
