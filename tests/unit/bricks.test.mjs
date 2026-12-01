import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bricksAround, connectedBricks, phaseVisibility } from '../../js/bricks/brick-behaviors.js';
import { cellRect } from '../../js/bricks/brick-board.js';
import { BrickFactory } from '../../js/bricks/brick-factory.js';
import { BRICK_TYPES } from '../../js/bricks/brick-types.js';
import { WORLD } from '../../js/core/game-config.js';
import { GameState as S } from '../../js/core/game-state.js';
import { createGame, level } from './game-fixture.mjs';

/**
 * A running game with one custom layout. The ball is parked out of the way so
 * tests drive damage directly and observe brick behaviour in isolation.
 */
function arena(layout, options = {}) {
  const game = createGame({ levels: [level(layout)], ...options });
  game.engine.launch();
  const ball = game.engine.balls[0];
  game.tick = (seconds) => {
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 1 / 60) {
      Object.assign(ball, { x: 360, y: 800, dirX: 0.6, dirY: -0.8, timeSinceBrick: 0 });
      game.engine.update(1 / 60, { axis: 0, targetX: null });
    }
  };
  game.hit = (column, row, source = 'ball', amount = 1) => {
    const brick = game.brickAt(column, row);
    return game.engine.damage.damage(brick, { source, amount });
  };
  return game;
}

describe('brick configuration', () => {
  it('defines ten types with unique codes', () => {
    const types = Object.values(BRICK_TYPES);
    assert.equal(types.length, 10);
    assert.equal(new Set(types.map((type) => type.code)).size, 10);
    for (const type of types) assert.ok(type.health >= 1 && type.points > 0);
  });

  it('creates every type through the factory with private ability state', () => {
    const factory = new BrickFactory();
    for (const [name, definition] of Object.entries(BRICK_TYPES)) {
      const first = factory.create(name, 1, 1);
      const second = factory.create(name, 2, 1);
      assert.equal(first.health, definition.health);
      assert.notEqual(first.id, second.id);
      for (const [index, ability] of first.abilities.entries()) {
        assert.notEqual(ability.state, second.abilities[index].state);
      }
    }
    assert.throws(() => factory.create('flash', 0, 0));
    assert.throws(() => factory.createFromCode('?', 0, 0));
  });

  it('accepts a new type without touching the engine', () => {
    const factory = new BrickFactory({
      types: { wasm: { code: 'W', health: 5, points: 999, color: '#fff', abilities: [] } },
    });
    assert.equal(factory.createFromCode('W', 0, 0).health, 5);
  });
});

describe('durability', () => {
  for (const [code, type, hits] of [['H', 'html', 1], ['C', 'css', 2], ['J', 'javascript', 2], ['D', 'database', 4], ['V', 'virus', 2], ['X', 'explosive', 1], ['E', 'electric', 2], ['I', 'invisible', 1], ['R', 'regeneration', 2]]) {
    it(`${type} needs ${hits} hit(s)`, () => {
      const game = arena([`${code}.......`, '........', '.......H']);
      for (let hit = 1; hit < hits; hit += 1) assert.equal(game.hit(0, 0), 'damaged');
      const brick = game.brickAt(0, 0);
      assert.equal(game.engine.damage.damage(brick, { source: 'ball', amount: 1 }), 'destroyed');
      assert.equal(game.brickAt(0, 0), null);
      assert.equal(game.engine.damage.damage(brick, { source: 'ball', amount: 1 }), 'ignored');
    });
  }

  it('database is worth more than basic bricks', () => {
    assert.ok(BRICK_TYPES.database.points > BRICK_TYPES.css.points);
    assert.ok(BRICK_TYPES.css.points > BRICK_TYPES.html.points);
  });

  it('is damaged by a real ball collision', () => {
    const game = createGame({ levels: [level(['....D...'])] });
    game.engine.launch();
    const brick = game.brickAt(4, 0);
    Object.assign(game.engine.balls[0], { x: brick.centerX, y: brick.y + 120 });
    game.engine.balls[0].setDirection(0.05, -1);
    game.run(0.5);
    assert.equal(brick.health, 3);
    assert.ok(game.engine.balls[0].dirY > 0, 'the ball bounced back');
  });
});

describe('firewall', () => {
  it('blocks damage until both shield charges are gone', () => {
    const game = arena(['F......H']);
    assert.equal(game.hit(0, 0), 'blocked');
    assert.equal(game.hit(0, 0), 'blocked');
    assert.equal(game.brickAt(0, 0).health, 1);
    assert.equal(game.count('shield:down'), 1);
    assert.equal(game.hit(0, 0), 'destroyed');
  });

  it('loses the whole shield to a mega ball without taking damage', () => {
    const game = arena(['F......H']);
    assert.equal(game.hit(0, 0, 'mega', 99), 'blocked');
    assert.equal(game.brickAt(0, 0).ability('shield').charges, 0);
    assert.equal(game.hit(0, 0, 'mega', 99), 'destroyed');
  });

  it('restores its shield only once', () => {
    const game = arena(['F......H']);
    game.hit(0, 0);
    game.hit(0, 0);
    game.tick(10.5);
    assert.equal(game.brickAt(0, 0).ability('shield').charges, 2);
    game.hit(0, 0);
    game.hit(0, 0);
    game.tick(30);
    assert.equal(game.brickAt(0, 0).ability('shield').charges, 0);
    assert.equal(game.count('shield:up'), 1);
  });
});

describe('javascript movement', () => {
  it('warns, then glides into a free cell without overlapping', () => {
    const game = arena(['H..J..H.']);
    const brick = game.brickAt(3, 0);
    const state = brick.ability('mover');
    let warnedBeforeMoving = false;
    const columns = new Set([brick.column]);
    for (let i = 0; i < 1800; i += 1) {
      const before = brick.x;
      game.tick(1 / 60);
      if (state.phase === 'warning') {
        warnedBeforeMoving = true;
        assert.equal(brick.x, before, 'does not move during the warning');
      }
      assert.ok(Math.abs(brick.x - before) < 16, 'motion is continuous');
      assert.ok(brick.column > 0 && brick.column < 6, 'stays between the walls of bricks');
      columns.add(brick.column);
    }
    assert.ok(warnedBeforeMoving);
    assert.ok(columns.size >= 3, 'changes position');
    for (let i = 0; i < 600 && state.phase === 'moving'; i += 1) game.tick(1 / 60);
    assert.equal(brick.x, cellRect(brick.column, 0).x, 'rests exactly on the grid');
  });

  it('never shares a cell, even with many movers', () => {
    const game = arena(['J.J.J.J.', '.J.J.J.J', 'J..JJ..J']);
    for (let i = 0; i < 3600; i += 1) {
      game.tick(1 / 60);
      const cells = game.engine.board.bricks.map((brick) => `${brick.column},${brick.row}`);
      assert.equal(new Set(cells).size, cells.length);
    }
    const { bricks } = game.engine.board;
    for (const a of bricks) {
      for (const b of bricks) {
        if (a !== b && a.row === b.row) assert.ok(Math.abs(a.x - b.x) >= a.width - 1, 'bricks overlap');
      }
      assert.ok(a.x >= 0 && a.x + a.width <= WORLD.width);
    }
  });

  it('stays put when boxed in and releases its claim when destroyed', () => {
    const boxed = arena(['HJH.....']);
    boxed.tick(10);
    assert.equal(boxed.brickAt(1, 0).x, cellRect(1, 0).x);

    const game = arena(['J.......', '.......H']);
    const brick = game.brickAt(0, 0);
    while (brick.ability('mover').phase !== 'warning') game.tick(1 / 60);
    const claimed = { ...brick.reservation };
    assert.equal(game.engine.board.isFree(claimed.column, claimed.row), false);
    game.engine.damage.damage(brick, { source: 'ball', amount: 5 });
    assert.equal(game.engine.board.isFree(claimed.column, claimed.row), true);
  });
});

describe('invisible', () => {
  const timing = BRICK_TYPES.invisible.abilities[0];

  it('cycles with long visible windows and gentle fades', () => {
    assert.equal(phaseVisibility(0, timing), 1);
    assert.equal(phaseVisibility(timing.visible + timing.fadeOut + 0.5, timing), 0);
    const halfway = phaseVisibility(timing.visible + timing.fadeOut / 2, timing);
    assert.ok(halfway > 0.4 && halfway < 0.6);
    assert.ok(timing.visible > timing.hidden, 'visible longer than hidden');
  });

  it('cannot be damaged or touched while hidden', () => {
    const game = arena(['I......H']);
    const brick = game.brickAt(0, 0);
    while (brick.visibility > 0) game.tick(1 / 60);
    assert.equal(brick.isSolid, false);
    assert.equal(game.hit(0, 0), 'blocked');
    assert.equal(game.hit(0, 0, 'explosion', 9), 'blocked');
    assert.equal(game.brickAt(0, 0), brick);
    while (!brick.isSolid) game.tick(1 / 60);
    assert.equal(game.hit(0, 0), 'destroyed');
  });

  it('waits for the ball to leave before reappearing on it', () => {
    const game = createGame({ levels: [level(['....I..H'])] });
    game.engine.launch();
    const brick = game.brickAt(4, 0);
    const ball = game.engine.balls[0];
    const hold = (x, y, seconds) => {
      for (let i = 0; i < seconds * 60; i += 1) {
        Object.assign(ball, { x, y, dirX: 0, dirY: -1 });
        game.engine.update(1 / 60, { axis: 0, targetX: null });
      }
    };
    while (brick.visibility > 0) hold(360, 800, 1 / 60);
    hold(brick.centerX, brick.centerY, 6);
    assert.equal(brick.isSolid, false);
    hold(360, 800, 2);
    assert.equal(brick.isSolid, true);
  });
});

describe('explosive', () => {
  it('damages the eight neighbours only, after a short delay', () => {
    const game = arena(['DDD.D...', 'DXD.....', 'DDD.....']);
    game.hit(1, 1);
    assert.equal(game.brickAt(0, 0).health, 4, 'blast is not instantaneous');
    game.tick(0.3);
    for (const [column, row] of [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) {
      assert.equal(game.brickAt(column, row).health, 2, `${column},${row}`);
    }
    assert.equal(game.brickAt(4, 0).health, 4);
  });

  it('chains through explosives, terminates and pays chain bonuses', () => {
    const game = arena(['XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '........', '.......H']);
    game.hit(0, 0);
    game.tick(3);
    assert.equal(game.engine.board.bricks.length, 1);
    assert.equal(game.count('explosion'), 24);
    assert.equal(game.engine.damage.pendingCount, 0);
    assert.ok(Math.max(...game.log.filter((e) => e.name === 'score:gain').map((e) => e.payload.chainDepth)) >= 7);
    assert.ok(game.log.some((e) => e.name === 'praise' && e.payload.key === 'critical'));
  });

  it('completes the level when the last bricks explode together', () => {
    const game = arena(['XXX.....']);
    game.hit(1, 0);
    game.tick(3);
    assert.equal(game.states.current, S.LEVEL_COMPLETED);
    assert.equal(game.count('level:completed'), 1);
  });
});

describe('electric', () => {
  it('shocks connected neighbours when hit', () => {
    const game = arena(['DDEDD..D']);
    game.hit(2, 0);
    game.tick(0.5);
    assert.equal(game.brickAt(1, 0).health, 3);
    assert.equal(game.brickAt(3, 0).health, 3);
    assert.equal(game.brickAt(0, 0).health, 4, 'a hit reaches two targets');
    assert.equal(game.brickAt(7, 0).health, 4, 'a gap breaks the connection');
  });

  it('reaches further when destroyed', () => {
    const game = arena(['DDEDD..D']);
    game.hit(2, 0, 'ball', 5);
    game.tick(0.6);
    for (const column of [0, 1, 3, 4]) assert.equal(game.brickAt(column, 0).health, 3, `column ${column}`);
    assert.equal(game.brickAt(7, 0).health, 4);
  });

  it('never loops between electric bricks', () => {
    const game = arena(['EEEEEEEE', 'EEEEEEEE', '........', '.......D']);
    game.hit(0, 0);
    game.tick(5);
    assert.equal(game.engine.damage.pendingCount, 0);
    const shocks = game.count('electric');
    game.tick(5);
    assert.equal(game.count('electric'), shocks);
  });

  it('traverses only touching bricks', () => {
    const game = arena(['H.H.....', 'HH......']);
    const found = connectedBricks(game.engine.board, game.brickAt(0, 0), 10).map((entry) => entry.brick.column + entry.brick.row * 10);
    assert.deepEqual(found.sort(), [10, 11].sort());
    assert.equal(bricksAround(game.engine.board, game.brickAt(0, 0)).length, 2);
  });
});

describe('virus', () => {
  it('waits, then infects a neighbour and toughens it', () => {
    const game = arena(['HVH....D']);
    game.tick(5);
    assert.equal(game.count('virus:infect'), 0);
    game.tick(1.5);
    assert.equal(game.count('virus:infect'), 1);
    const infected = game.engine.board.bricks.find((brick) => brick.infection);
    assert.deepEqual([infected.health, infected.points], [2, BRICK_TYPES.html.points + 150]);
    assert.equal(game.hit(infected.column, 0), 'damaged');
    assert.equal(game.hit(infected.column, 0), 'destroyed', 'destroying it in time stops the spread');
    game.tick(1);
  });

  it('turns an ignored infected brick into a new virus', () => {
    const game = arena(['HVH.....']);
    game.tick(18);
    assert.ok(game.count('virus:born') >= 1);
    assert.ok(game.engine.board.bricks.filter((brick) => brick.type === 'virus').length >= 2);
  });

  it('only targets basic bricks', () => {
    const game = arena(['DVF.....', 'XER.....']);
    game.tick(40);
    assert.equal(game.count('virus:infect'), 0);
  });

  for (const difficulty of ['easy', 'normal', 'hard']) {
    it(`keeps replication bounded on ${difficulty}, even if ignored for minutes`, () => {
      const rules = BRICK_TYPES.virus.abilities[0];
      const game = arena(Array.from({ length: 6 }, (_, row) => (row === 2 ? 'HHVHHVHH' : 'HHHHHHHH')), { settings: { difficulty } });
      let most = 0;
      for (let second = 0; second < 240; second += 1) {
        game.tick(1);
        const threats = game.engine.board.bricks.filter((brick) => brick.type === 'virus' || brick.infection).length;
        most = Math.max(most, threats);
      }
      assert.ok(most <= rules.maxThreats, `peak ${most}`);
      assert.ok(game.count('virus:born') <= rules.maxBirths);
      assert.equal(game.engine.board.bricks.length, 48, 'transformation never adds or loses cells');
      assert.ok(game.engine.board.bricks.every((brick) => !brick.infection), 'no infection lingers forever');
      const settled = game.count('virus:infect');
      game.tick(60);
      assert.equal(game.count('virus:infect'), settled, 'spreading stops for good');
    });
  }

  it('restores a brick whose infection fades', () => {
    const game = arena(['HVH.....']);
    game.engine.world.virusBirths = 99;
    game.tick(40);
    for (const brick of game.engine.board.bricks.filter((entry) => entry.type === 'html')) {
      assert.deepEqual([brick.health, brick.maxHealth, brick.points, brick.infection], [1, 1, 100, null]);
    }
  });

  it('attacks the player on a cooldown', () => {
    const game = arena(['V......D']);
    game.tick(8.5);
    assert.equal(game.count('virus:attack'), 0);
    game.tick(16);
    assert.equal(game.count('virus:attack'), 2);
  });
});

describe('regeneration', () => {
  it('repairs a damaged neighbour after its cooldown', () => {
    const game = arena(['DR......']);
    game.hit(0, 0);
    game.hit(0, 0);
    game.tick(5.5);
    assert.equal(game.brickAt(0, 0).health, 2);
    game.tick(1);
    assert.equal(game.brickAt(0, 0).health, 3);
    assert.equal(game.count('regen'), 1);
  });

  it('is limited by charges and per brick', () => {
    const game = arena(['DRD.....']);
    for (const column of [0, 2]) {
      for (let i = 0; i < 3; i += 1) game.hit(column, 0);
    }
    game.tick(90);
    assert.equal(game.count('regen'), 3);
    assert.ok(game.brickAt(0, 0).health <= 3 && game.brickAt(2, 0).health <= 3);
  });

  it('never heals itself or other regeneration bricks, nor beyond full health', () => {
    const game = arena(['RRH.....']);
    game.hit(0, 0);
    game.hit(1, 0);
    game.tick(40);
    assert.equal(game.count('regen'), 0);
    assert.equal(game.brickAt(0, 0).health, 1);
    assert.equal(game.brickAt(2, 0).health, 1);
  });
});

describe('smart bricks while not playing', () => {
  it('do nothing before launch or during pause', () => {
    const game = createGame({ levels: [level(['HVHI.J.R'])] });
    game.run(30);
    assert.equal(game.log.filter((entry) => entry.name.startsWith('virus')).length, 0);
    game.engine.launch();
    game.run(0.2);
    game.states.transition(S.PAUSED);
    const frozen = JSON.stringify(game.engine.board.bricks.map((b) => [b.x, b.health, b.visibility, b.abilities.map((a) => a.state)]));
    game.run(60);
    assert.equal(JSON.stringify(game.engine.board.bricks.map((b) => [b.x, b.health, b.visibility, b.abilities.map((a) => a.state)])), frozen);
  });

  it('survive restarting the level in the middle of a chain reaction', () => {
    const game = arena(['XXXXXXXX']);
    game.hit(0, 0);
    game.tick(0.2);
    assert.ok(game.engine.damage.pendingCount > 0);
    game.states.transition(S.PAUSED);
    game.engine.restartLevel();
    assert.equal(game.engine.damage.pendingCount, 0);
    game.engine.launch();
    game.run(0.4);
    assert.ok(game.engine.board.bricks.length >= 7);
  });
});
