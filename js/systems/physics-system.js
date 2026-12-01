import { BALL, WORLD } from '../core/game-config.js';
import { bounceOffPaddle, findBrickContact } from './collision-system.js';

/** A ball never advances more than this share of its radius per sub-step. */
const MAX_STEP_PER_RADIUS = 0.5;

function bounceOffWalls(ball) {
  let hit = false;
  if (ball.x - ball.radius < 0) {
    ball.x = ball.radius;
    ball.dirX = Math.abs(ball.dirX);
    hit = true;
  } else if (ball.x + ball.radius > WORLD.width) {
    ball.x = WORLD.width - ball.radius;
    ball.dirX = -Math.abs(ball.dirX);
    hit = true;
  }
  if (ball.y - ball.radius < 0) {
    ball.y = ball.radius;
    ball.dirY = Math.abs(ball.dirY);
    hit = true;
  }
  return hit;
}

/**
 * Moves one free ball through a frame. The frame is split into sub-steps small
 * enough that the ball cannot tunnel through a brick or the paddle, whatever
 * the frame rate.
 *
 * @param {object} world
 * @param {import('../entities/paddle.js').Paddle} world.paddle
 * @param {() => Iterable<object>} world.bricks
 * @param {(ball, found) => void} world.onBrick
 * @param {(ball) => void} world.onPaddle
 * @param {(ball) => void} world.onWall
 * @param {(ball) => boolean} world.onFloor returns true if the ball was saved
 */
export function moveBall(ball, speed, dt, world) {
  const steps = Math.max(1, Math.ceil((speed * dt) / (ball.radius * MAX_STEP_PER_RADIUS)));
  const stepTime = dt / steps;

  for (let step = 0; step < steps; step += 1) {
    ball.x += ball.dirX * speed * stepTime;
    ball.y += ball.dirY * speed * stepTime;

    if (bounceOffWalls(ball)) {
      ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
      world.onWall(ball);
    }

    if (bounceOffPaddle(ball, world.paddle)) world.onPaddle(ball);

    // Bricks the ball already passes through are forgotten once left behind.
    for (const brick of ball.piercing) {
      if (!brick.isSolid || !findBrickContact(ball, [brick])) ball.piercing.delete(brick);
    }
    const found = findBrickContact(ball, world.bricks(), ball.piercing);
    if (found) {
      world.onBrick(ball, found);
      // A brick can push the ball towards a wall: keep it inside the world.
      bounceOffWalls(ball);
    }

    if (ball.dirY > 0 && world.onFloor(ball)) continue;
    if (ball.y - ball.radius > WORLD.height) {
      ball.lost = true;
      return;
    }
  }
}
