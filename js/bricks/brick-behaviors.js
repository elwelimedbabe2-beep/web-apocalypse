/**
 * Composable brick abilities. Every hook is optional:
 *
 *   create(brick, params) -> private state
 *   update(brick, dt, context)
 *   filterDamage(brick, hit, context) -> hit to apply, or null to block it
 *   onHit(brick, hit, context)
 *   onDestroyed(brick, hit, context)
 *
 * `context` is { state, params, world }. Anything that spreads or repeats is
 * bounded by a counter, so no combination of bricks can loop forever.
 */
import { GRID } from '../core/game-config.js';
import { SOLID_VISIBILITY } from '../entities/brick.js';
import { circleRectContact } from '../systems/collision-system.js';
import { Ease, lerp, pickRandom, randomRange } from '../utils/math-utils.js';
import { cellRect } from './brick-board.js';

/** Bricks whose centres lie within one cell of this one, diagonals included. */
export function bricksAround(board, brick) {
  const reachX = (GRID.cellWidth + GRID.gap) * 1.25;
  const reachY = (GRID.cellHeight + GRID.gap) * 1.25;
  return board.bricks.filter((other) => other !== brick
    && Math.abs(other.centerX - brick.centerX) <= reachX
    && Math.abs(other.centerY - brick.centerY) <= reachY);
}

/** Up to `limit` bricks reachable through touching cells, nearest first. */
export function connectedBricks(board, origin, limit) {
  const found = [];
  const seen = new Set([origin]);
  let frontier = [origin];
  while (frontier.length > 0 && found.length < limit) {
    const next = [];
    for (const from of frontier) {
      for (const other of board.neighbors(from)) {
        if (seen.has(other) || found.length >= limit) continue;
        seen.add(other);
        next.push(other);
        found.push({ brick: other, from });
      }
    }
    frontier = next;
  }
  return found;
}

const overlapsBall = (brick, balls, margin = 0) => balls.some((ball) => circleRectContact(
  ball.x, ball.y, ball.radius + margin, brick.x, brick.y, brick.width, brick.height,
) !== null);

/* ---------------- JavaScript: telegraphed sideways jumps ---------------- */

function moveTargets(brick, board, maxStep) {
  const targets = [];
  for (const direction of [-1, 1]) {
    for (let step = 1; step <= maxStep; step += 1) {
      const column = brick.column + direction * step;
      // The whole path must be empty: scripts never pass through other bricks.
      if (!board.isFree(column, brick.row)) break;
      targets.push({ column, direction });
    }
  }
  return targets;
}

/** True when a ball sits anywhere between the brick and its destination. */
function pathHasBall(brick, targetX, balls) {
  const x = Math.min(brick.x, targetX);
  const width = Math.abs(targetX - brick.x) + brick.width;
  return overlapsBall({ x, y: brick.y, width, height: brick.height }, balls, 14);
}

const mover = {
  create: () => ({ phase: 'idle', timer: null, direction: 0, progress: 0, fromX: 0 }),
  update(brick, dt, { state, params, world }) {
    const { board, random } = world;
    if (state.phase === 'idle') {
      state.timer ??= randomRange(random, params.minInterval, params.maxInterval);
      state.timer -= dt;
      if (state.timer > 0) return;
      const target = pickRandom(random, moveTargets(brick, board, params.maxStep));
      if (!target || !board.reserve(brick, target.column, brick.row)) {
        state.timer = 0.8;
        return;
      }
      state.phase = 'warning';
      state.direction = target.direction;
      state.timer = params.warning;
    } else if (state.phase === 'warning') {
      state.timer -= dt;
      if (state.timer > 0) return;
      const targetX = cellRect(brick.reservation.column, brick.row).x;
      // Never jump onto a ball: that would be an unfair deflection.
      if (pathHasBall(brick, targetX, world.balls)) {
        board.release(brick);
        state.phase = 'idle';
        state.timer = 0.8;
        return;
      }
      state.phase = 'moving';
      state.progress = 0;
      state.fromX = brick.x;
    } else {
      state.progress = Math.min(1, state.progress + dt / params.travel);
      const targetX = cellRect(brick.reservation.column, brick.row).x;
      brick.x = lerp(state.fromX, targetX, Ease.inOutCubic(state.progress));
      if (state.progress < 1) return;
      board.occupyReservation(brick);
      state.phase = 'idle';
      state.timer = null;
    }
  },
};

/* ---------------- Firewall: shield absorbs damage ---------------- */

const shield = {
  create: (brick, params) => ({ charges: params.charges, recharges: 0, timer: 0, ripple: 0 }),
  update(brick, dt, { state, params, world }) {
    state.ripple = Math.max(0, state.ripple - dt);
    if (state.charges > 0 || state.recharges >= params.maxRecharges) return;
    state.timer += dt * world.difficulty.threatPace;
    if (state.timer < params.recharge) return;
    state.charges = params.charges;
    state.recharges += 1;
    state.ripple = 0.45;
    world.events.emit('shield:up', { brick });
  },
  filterDamage(brick, hit, { state, world }) {
    if (state.charges <= 0) return hit;
    // A mega ball shatters the whole shield; anything else removes one charge.
    state.charges = hit.source === 'mega' ? 0 : state.charges - 1;
    state.ripple = 0.45;
    state.timer = 0;
    world.scoring.brickHit(brick);
    world.events.emit(state.charges > 0 ? 'shield:hit' : 'shield:down', { brick });
    return null;
  },
};

/* ---------------- Virus: limited, delayed infection ---------------- */

const countThreats = (board) => board.bricks.reduce(
  (total, brick) => total + (brick.type === 'virus' || brick.infection ? 1 : 0), 0,
);

function infect(source, target, state, params, world) {
  target.infection = {
    timer: params.incubation,
    duration: params.incubation,
    generation: state.generation + 1,
    rules: params,
  };
  // Infected bricks are tougher, and worth more when destroyed in time.
  target.health += 1;
  target.maxHealth += 1;
  target.points += params.infectionBonus;
  world.events.emit('virus:infect', { source, target });
}

/** Removes an infection without creating a new virus. */
function cure(brick) {
  brick.maxHealth -= 1;
  brick.health = Math.min(brick.health, brick.maxHealth);
  brick.points -= brick.infection.rules.infectionBonus;
  brick.infection = null;
}

/**
 * Advances the incubation of an infected brick. When it runs out the brick turns
 * into a new virus, within the level's limits; otherwise the infection fades.
 */
export function updateInfection(brick, dt, world) {
  const infection = brick.infection;
  if (!infection) return;
  infection.timer -= dt * world.difficulty.threatPace;
  if (infection.timer > 0) return;

  const { rules, generation } = infection;
  if (world.virusBirths >= rules.maxBirths || generation > rules.maxGeneration) {
    cure(brick);
    return;
  }
  world.virusBirths += 1;
  const virus = world.transform(brick, 'virus');
  const state = virus.ability('virus');
  state.generation = generation;
  state.infections = Math.max(0, rules.infections - generation);
  world.events.emit('virus:born', { brick: virus });
}

const virus = {
  create: (brick, params) => ({
    generation: 0,
    infections: params.infections,
    timer: params.firstDelay,
    attackTimer: params.firstAttack,
    age: 0,
  }),
  update(brick, dt, { state, params, world }) {
    const pace = world.difficulty.threatPace;
    state.age += dt;

    state.attackTimer -= dt * pace;
    if (state.attackTimer <= 0) {
      state.attackTimer = params.attackCooldown;
      world.events.emit('virus:attack', { x: brick.centerX, y: brick.y + brick.height });
    }

    if (state.infections <= 0) return;
    state.timer -= dt * pace;
    if (state.timer > 0) return;
    const targets = bricksAround(world.board, brick).filter(
      (other) => !other.infection && params.targets.includes(other.type),
    );
    const target = pickRandom(world.random, targets);
    if (!target || countThreats(world.board) >= params.maxThreats) {
      state.timer = 1.5;
      return;
    }
    infect(brick, target, state, params, world);
    state.infections -= 1;
    state.timer = params.cooldown;
  },
};

/* ---------------- Explosive ---------------- */

const explosive = {
  onDestroyed(brick, hit, { params, world }) {
    const chainDepth = hit.chainDepth + 1;
    world.events.emit('explosion', { x: brick.centerX, y: brick.centerY, chainDepth });
    for (const other of bricksAround(world.board, brick)) {
      world.damage.schedule(other, { source: 'explosion', amount: params.damage, chainDepth }, params.delay);
    }
  },
};

/* ---------------- Electric ---------------- */

function shock(brick, count, chainDepth, params, world) {
  const targets = connectedBricks(world.board, brick, count);
  if (targets.length === 0) return;
  world.events.emit('electric', {
    arcs: targets.map(({ brick: target, from }) => ({
      x1: from.centerX, y1: from.centerY, x2: target.centerX, y2: target.centerY,
    })),
  });
  targets.forEach(({ brick: target }, index) => {
    world.damage.schedule(
      target,
      { source: 'electric', amount: params.damage, chainDepth },
      params.delay * (index + 1),
    );
  });
}

const electric = {
  create: () => ({ cooldown: 0 }),
  update(brick, dt, { state }) {
    state.cooldown = Math.max(0, state.cooldown - dt);
  },
  onHit(brick, hit, { state, params, world }) {
    // Electricity does not re-trigger itself, so two bricks cannot ping-pong.
    if (hit.source === 'electric' || state.cooldown > 0) return;
    state.cooldown = params.cooldown;
    shock(brick, params.hitTargets, hit.chainDepth + 1, params, world);
  },
  onDestroyed(brick, hit, { params, world }) {
    if (hit.chainDepth < params.maxChain) {
      shock(brick, params.destroyTargets, hit.chainDepth + 1, params, world);
    }
  },
};

/* ---------------- Invisible: fades in and out ---------------- */

export function phaseVisibility(time, { visible, fadeOut, hidden, fadeIn }) {
  let t = time % (visible + fadeOut + hidden + fadeIn);
  if (t < visible) return 1;
  t -= visible;
  if (t < fadeOut) return 1 - t / fadeOut;
  t -= fadeOut;
  if (t < hidden) return 0;
  return (t - hidden) / fadeIn;
}

const phasing = {
  // Neighbouring ghosts start at different moments, all of them visible.
  create: (brick, params) => ({ time: ((brick.column * 7 + brick.row * 11) % 10) / 10 * params.visible }),
  update(brick, dt, { state, params, world }) {
    const next = phaseVisibility(state.time + dt, params);
    // Wait rather than materialise on top of a ball.
    if (!brick.isSolid && next >= SOLID_VISIBILITY && overlapsBall(brick, world.balls, 4)) return;
    state.time += dt;
    brick.visibility = next;
  },
  filterDamage: (brick, hit) => (brick.visibility >= SOLID_VISIBILITY ? hit : null),
};

/* ---------------- Regeneration ---------------- */

const regeneration = {
  create: (brick, params) => ({ timer: params.cooldown, charges: params.charges, healed: new Map() }),
  update(brick, dt, { state, params, world }) {
    if (state.charges <= 0) return;
    state.timer -= dt * world.difficulty.threatPace;
    if (state.timer > 0) return;
    // Never itself or its own kind, so two healers cannot sustain each other.
    const wounded = bricksAround(world.board, brick).filter((other) => other.type !== brick.type
      && other.health < other.maxHealth
      && (state.healed.get(other) ?? 0) < params.perBrickLimit);
    const missing = (other) => other.maxHealth - other.health;
    const target = wounded.sort((a, b) => missing(b) - missing(a))[0];
    if (!target) {
      state.timer = 1;
      return;
    }
    target.health += 1;
    state.healed.set(target, (state.healed.get(target) ?? 0) + 1);
    state.charges -= 1;
    state.timer = params.cooldown;
    world.events.emit('regen', { source: brick, target });
  },
};

export const BEHAVIORS = Object.freeze({
  mover, shield, virus, explosive, electric, phasing, regeneration,
});
