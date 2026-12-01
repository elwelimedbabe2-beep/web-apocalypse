/** Pure collision geometry: no game rules and no side effects beyond bounces. */
import { BALL, PADDLE, WORLD } from '../core/game-config.js';
import { clamp } from '../utils/math-utils.js';

/**
 * Contact between a circle and an axis-aligned rectangle.
 * @returns {{normalX: number, normalY: number, depth: number}|null} the unit
 *   normal pointing from the rectangle to the circle and the overlap along it
 */
export function circleRectContact(cx, cy, radius, rx, ry, width, height) {
  const nearestX = clamp(cx, rx, rx + width);
  const nearestY = clamp(cy, ry, ry + height);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const distanceSquared = dx * dx + dy * dy;
  if (distanceSquared >= radius * radius) return null;

  if (distanceSquared > 1e-9) {
    const distance = Math.sqrt(distanceSquared);
    return { normalX: dx / distance, normalY: dy / distance, depth: radius - distance };
  }

  // The centre is inside the rectangle: leave through the closest side.
  const exits = [
    { normalX: -1, normalY: 0, depth: cx - rx },
    { normalX: 1, normalY: 0, depth: rx + width - cx },
    { normalX: 0, normalY: -1, depth: cy - ry },
    { normalX: 0, normalY: 1, depth: ry + height - cy },
  ];
  const exit = exits.reduce((best, side) => (side.depth < best.depth ? side : best));
  return { ...exit, depth: exit.depth + radius };
}

/** Moves the ball out of an obstacle along the contact normal. */
export function separate(ball, contact) {
  ball.x += contact.normalX * contact.depth;
  ball.y += contact.normalY * contact.depth;
}

/**
 * Mirrors the direction about the normal, only when the ball is approaching.
 * @returns {boolean} whether a bounce happened
 */
export function reflect(ball, normalX, normalY) {
  const approach = ball.dirX * normalX + ball.dirY * normalY;
  if (approach >= 0) return false;
  ball.setDirection(ball.dirX - 2 * approach * normalX, ball.dirY - 2 * approach * normalY);
  return true;
}

/** The solid brick overlapping the ball the most, if any. */
export function findBrickContact(ball, bricks, ignore) {
  let best = null;
  for (const brick of bricks) {
    if (!brick.isSolid || ignore?.has(brick)) continue;
    const contact = circleRectContact(ball.x, ball.y, ball.radius, brick.x, brick.y, brick.width, brick.height);
    if (contact && (!best || contact.depth > best.contact.depth)) best = { brick, contact };
  }
  return best;
}

/**
 * Paddle bounce. The outgoing angle depends on where the ball lands, which is
 * what lets the player aim, plus a little spin from the paddle's motion.
 * @returns {boolean} true when the ball was sent upwards
 */
export function bounceOffPaddle(ball, paddle) {
  const contact = circleRectContact(
    ball.x, ball.y, ball.radius, paddle.left, paddle.y, paddle.width, paddle.height,
  );
  if (!contact) return false;

  // A hit low on the side cannot be saved: deflect sideways and let it fall.
  if (ball.y > paddle.y + paddle.height * 0.6) {
    const side = ball.x < paddle.x ? -1 : 1;
    const beside = side < 0 ? paddle.left - ball.radius : paddle.right + ball.radius;
    // A paddle resting against a wall must not squeeze the ball through it.
    ball.x = clamp(beside, ball.radius, WORLD.width - ball.radius);
    ball.setDirection(side * Math.abs(ball.dirX || 0.5), Math.abs(ball.dirY));
    return false;
  }
  if (ball.dirY <= 0) return false;

  const offset = clamp((ball.x - paddle.x) / (paddle.width / 2), -1, 1);
  const angle = clamp(
    offset * PADDLE.maxBounceAngle + paddle.velocity * PADDLE.spin,
    -PADDLE.maxBounceAngle,
    PADDLE.maxBounceAngle,
  );
  ball.y = paddle.y - ball.radius;
  ball.setDirection(Math.sin(angle), -Math.cos(angle));
  ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
  return true;
}
