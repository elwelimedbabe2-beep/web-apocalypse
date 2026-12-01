import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BALL, PADDLE, WORLD } from '../../js/core/game-config.js';
import { GameState as S } from '../../js/core/game-state.js';
import { Ball } from '../../js/entities/ball.js';
import { Paddle } from '../../js/entities/paddle.js';
import { bounceOffPaddle, circleRectContact, reflect } from '../../js/systems/collision-system.js';
import { moveBall } from '../../js/systems/physics-system.js';
import { autopilot, createGame, FRAME, IDLE, level } from './game-fixture.mjs';

const near = (actual, expected, tolerance = 1e-6) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`,
);

const rect = [100, 100, 80, 40];
const ballAt = (x, y, dx, dy) => {
  const ball = new Ball({ x, y, radius: BALL.radius });
  ball.setDirection(dx, dy);
  return ball;
};
const openField = (overrides = {}) => ({
  paddle: Object.assign(new Paddle(), { x: -1000 }),
  bricks: () => [],
  onBrick() {},
  onPaddle() {},
  onWall() {},
  onFloor: () => false,
  ...overrides,
});

describe('collision geometry', () => {
  for (const [name, x, y, nx, ny] of [
    ['left', 94, 120, -1, 0], ['right', 186, 120, 1, 0], ['top', 140, 94, 0, -1], ['bottom', 140, 146, 0, 1],
  ]) {
    it(`finds a ${name} side contact`, () => {
      const contact = circleRectContact(x, y, 9, ...rect);
      near(contact.normalX, nx);
      near(contact.normalY, ny);
      near(contact.depth, 3);
    });
  }

  for (const [name, x, y] of [['top-left', 95, 95], ['top-right', 185, 95], ['bottom-left', 95, 145], ['bottom-right', 185, 145]]) {
    it(`finds a diagonal normal at the ${name} corner`, () => {
      const contact = circleRectContact(x, y, 9, ...rect);
      near(Math.abs(contact.normalX), Math.SQRT1_2);
      near(Math.abs(contact.normalY), Math.SQRT1_2);
    });
  }

  it('pushes a ball that is inside out through the nearest side', () => {
    const contact = circleRectContact(103, 120, 9, ...rect);
    assert.deepEqual([contact.normalX, contact.normalY, contact.depth], [-1, 0, 12]);
  });

  it('reports no contact when apart', () => {
    assert.equal(circleRectContact(80, 80, 9, ...rect), null);
    assert.equal(circleRectContact(140, 90.9, 9, ...rect), null);
  });

  it('reflects only an approaching ball', () => {
    const ball = ballAt(0, 0, 0.6, 0.8);
    assert.equal(reflect(ball, 0, -1), true);
    near(ball.dirY, -0.8);
    assert.equal(reflect(ball, 0, -1), false);
    near(ball.dirY, -0.8);
  });
});

describe('paddle', () => {
  const landing = (offset) => {
    const paddle = new Paddle();
    const ball = ballAt(paddle.x + offset * (paddle.width / 2), paddle.y - 5, 0, 1);
    assert.equal(bounceOffPaddle(ball, paddle), true);
    return ball;
  };

  it('sends the ball up at an angle set by where it lands', () => {
    assert.ok(landing(0).dirY < -0.99);
    assert.ok(landing(0.9).dirX > 0.7);
    assert.ok(landing(-0.9).dirX < -0.7);
    assert.ok(landing(1).dirY < -0.4, 'even the edge keeps a useful upward speed');
  });

  it('ignores a ball that is already leaving', () => {
    const paddle = new Paddle();
    assert.equal(bounceOffPaddle(ballAt(paddle.x, paddle.y - 5, 0.5, -0.8), paddle), false);
  });

  it('deflects a late side hit without saving the ball', () => {
    const paddle = new Paddle();
    const ball = ballAt(paddle.left - 5, paddle.y + 14, 0.5, 0.8);
    assert.equal(bounceOffPaddle(ball, paddle), false);
    assert.ok(ball.dirX < 0 && ball.dirY > 0);
    assert.ok(ball.x <= paddle.left - ball.radius);
  });

  it('never squeezes a ball through the wall on a side hit', () => {
    const paddle = Object.assign(new Paddle(), { x: PADDLE.width / 2 });
    const ball = ballAt(2 + BALL.radius, paddle.y + 15, -0.3, 0.9);
    bounceOffPaddle(ball, paddle);
    assert.ok(ball.x >= ball.radius);
  });

  it('stays inside the playfield with keyboard and pointer input', () => {
    const paddle = new Paddle();
    for (let i = 0; i < 300; i += 1) paddle.update(FRAME, { axis: -1, targetX: null });
    near(paddle.left, 0);
    for (let i = 0; i < 300; i += 1) paddle.update(FRAME, { axis: 0, targetX: 99999 });
    near(paddle.right, WORLD.width);
  });

  it('moves faster with higher sensitivity', () => {
    const travel = (sensitivity) => {
      const paddle = new Paddle();
      for (let i = 0; i < 6; i += 1) paddle.update(FRAME, { axis: 1, targetX: null }, sensitivity);
      return paddle.x - WORLD.width / 2;
    };
    assert.ok(travel(2) > travel(1) * 1.8);
    assert.ok(travel(0.5) < travel(1) * 0.6);
  });
});

describe('ball physics', () => {
  for (const [name, x, y, dx, dy, check] of [
    ['left', 12, 400, -1, -0.5, (b) => b.dirX > 0],
    ['right', WORLD.width - 12, 400, 1, -0.5, (b) => b.dirX < 0],
    ['top', 300, 12, 0.5, -1, (b) => b.dirY > 0],
  ]) {
    it(`bounces off the ${name} wall and stays inside`, () => {
      const ball = ballAt(x, y, dx, dy);
      moveBall(ball, 800, 0.05, openField());
      assert.ok(check(ball));
      assert.ok(ball.x >= ball.radius && ball.x <= WORLD.width - ball.radius && ball.y >= ball.radius);
    });
  }

  it('never tunnels through a brick at high speed and long frames', () => {
    const brick = { x: 300, y: 300, width: 79, height: 38, isSolid: true };
    for (const [x, y, dx, dy] of [[340, 600, 0, -1], [340, 100, 0, 1], [100, 319, 1, 0], [600, 319, -1, 0]]) {
      const ball = ballAt(x, y, dx, dy);
      let hits = 0;
      moveBall(ball, 6000, 0.08, openField({ bricks: () => [brick], onBrick: () => { hits += 1; ball.lost = false; ball.setDirection(-ball.dirX, -ball.dirY); } }));
      assert.ok(hits >= 1, `missed brick from ${x},${y}`);
    }
  });

  it('marks a ball lost below the floor', () => {
    const ball = ballAt(300, WORLD.height - 5, 0, 1);
    moveBall(ball, 600, 0.05, openField());
    assert.equal(ball.lost, true);
  });

  it('keeps shallow paths away from the horizontal', () => {
    const ball = ballAt(300, 300, 1, 0.001);
    ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
    assert.ok(Math.abs(ball.dirY) >= BALL.minVertical - 1e-9);
    near(Math.hypot(ball.dirX, ball.dirY), 1);
  });
});

describe('engine session', () => {
  const oneRow = [level(['HHHHHHHH'])];

  it('waits in READY with the ball on the paddle', () => {
    const game = createGame({ levels: oneRow });
    game.run(1, { axis: 1, targetX: null });
    assert.equal(game.states.current, S.READY);
    near(game.engine.balls[0].x, game.engine.paddle.x);
    near(game.engine.balls[0].y, PADDLE.y - BALL.radius);
    assert.equal(game.engine.time, 0);
  });

  it('launches into PLAYING only once', () => {
    const game = createGame({ levels: oneRow });
    assert.equal(game.engine.launch(), true);
    assert.equal(game.engine.launch(), false);
    game.run(0.2);
    assert.ok(game.engine.balls[0].y < PADDLE.y - 40);
  });

  it('freezes completely while paused and resumes identically', () => {
    const play = (pause) => {
      const game = createGame({ levels: oneRow, seed: 3 });
      game.engine.launch();
      game.run(0.5);
      if (pause) {
        game.states.transition(S.PAUSED);
        const frozen = JSON.stringify([game.engine.balls, game.engine.paddle.x, game.engine.scoring.score, game.engine.clock]);
        game.run(5, { axis: 1, targetX: null });
        assert.equal(JSON.stringify([game.engine.balls, game.engine.paddle.x, game.engine.scoring.score, game.engine.clock]), frozen);
        game.states.transition(S.PLAYING);
      }
      game.run(1);
      return [game.engine.balls[0]?.x, game.engine.balls[0]?.y, game.engine.scoring.score];
    };
    assert.deepEqual(play(true), play(false));
  });

  it('moves the ball the same distance at 30 and 144 frames per second', () => {
    const position = (fps) => {
      const game = createGame({ levels: [level(['H.......'])], seed: 11 });
      game.engine.launch();
      game.run(1.5, IDLE, 1 / fps);
      return game.engine.balls[0];
    };
    const slow = position(30);
    const fast = position(144);
    near(slow.x, fast.x, 12);
    near(slow.y, fast.y, 12);
  });

  it('loses a life, serves again, then ends the game after a short delay', () => {
    const game = createGame({ levels: oneRow });
    const { engine, states } = game;
    for (let life = 3; life > 0; life -= 1) {
      assert.equal(engine.lives, life);
      engine.launch();
      Object.assign(engine.balls[0], { x: 40, y: WORLD.height - 20 });
      engine.balls[0].setDirection(0, 1);
      engine.paddle.x = 600;
      game.run(0.3, { axis: 0, targetX: 600 });
      if (life > 1) assert.equal(states.current, S.READY);
    }
    assert.equal(engine.lives, 0);
    assert.equal(states.current, S.PLAYING, 'effects finish before the summary');
    game.run(2);
    assert.equal(states.current, S.GAME_OVER);
    assert.equal(game.count('game:over'), 1);
    assert.equal(engine.lastResult.levelsCompleted, 0);
  });

  it('restarts a level repeatedly with the starting score, lives and bricks', () => {
    const game = createGame({ levels: oneRow });
    const { engine, states } = game;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      engine.launch();
      autopilot(game, { maxSeconds: 3 });
      assert.ok(engine.scoring.score > 0);
      if (states.current !== S.PAUSED) states.transition(S.PAUSED);
      assert.equal(engine.restartLevel(), true);
      assert.equal(states.current, S.READY);
      assert.deepEqual([engine.scoring.score, engine.lives, engine.board.bricks.length, engine.balls.length], [0, 3, 8, 1]);
    }
  });

  it('clears everything when the session ends', () => {
    const game = createGame({ levels: oneRow });
    game.engine.launch();
    autopilot(game, { maxSeconds: 4 });
    const earned = game.engine.scoring.score;
    game.engine.endSession();
    assert.equal(game.engine.active, false);
    assert.deepEqual([game.engine.balls.length, game.engine.board.bricks.length, game.engine.scoring.score], [0, 0, 0]);
    assert.equal(game.bestScore.get(), earned);
    game.run(1);
    assert.equal(game.engine.clock, 0);
  });

  it('applies difficulty and ball speed settings during play', () => {
    const game = createGame({ levels: oneRow });
    const base = game.engine.ballSpeed;
    game.preferences.values.ballSpeed = 1.3;
    near(game.engine.ballSpeed, base * 1.3);
    game.preferences.values.difficulty = 'hard';
    assert.ok(game.engine.ballSpeed > base * 1.3);
    game.run(2);
    assert.ok(game.engine.paddle.width < PADDLE.width);
    assert.equal(game.engine.lives, 3);
  });

  it('can be cleared by a player and reports the bonuses', () => {
    const game = createGame({ levels: [oneRow[0], level(['..HH....'])] });
    autopilot(game);
    assert.equal(game.states.current, S.LEVEL_COMPLETED);
    const result = game.engine.lastResult;
    assert.equal(result.isFinal, false);
    assert.equal(result.score, result.brickScore + result.bonus.total);
    assert.ok(result.bonus.clear > 0);
    assert.equal(result.bonus.perfect > 0, result.perfect);

    const carried = game.engine.scoring.score;
    assert.equal(game.engine.nextLevel(), true);
    assert.equal(game.states.current, S.READY);
    assert.equal(game.engine.levelNumber, 2);
    assert.equal(game.engine.scoring.score, carried);
    autopilot(game);
    assert.equal(game.engine.lastResult.isFinal, true);
    assert.equal(game.engine.nextLevel(), false);
  });
});
