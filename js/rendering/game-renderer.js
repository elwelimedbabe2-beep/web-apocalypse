/** Draws one frame of the playfield in logical world coordinates. */
import { POWERUPS, SHIELD_Y, WORLD } from '../core/game-config.js';
import { createSprite, resizeCanvas, roundedRectPath } from '../utils/canvas-utils.js';
import { TAU } from '../utils/math-utils.js';
import { BrickRenderer } from './brick-renderer.js';
import { drawEffects, drawFlashes, drawGhosts } from './effects-renderer.js';
import { paintCapsule, paintLaser } from './power-icons.js';

const TRAIL_LENGTH = 16;
const SHORT_TRAIL = 5;
const GLOW_SIZE = 64;

function glowSprite(color, scale) {
  return createSprite(GLOW_SIZE, GLOW_SIZE, scale, (ctx) => {
    const half = GLOW_SIZE / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.28, `${color}99`);
    gradient.addColorStop(1, `${color}00`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  });
}

export class GameRenderer {
  #canvas;
  #ctx;
  #scale = 1;
  #background = null;
  #colors = { top: '#070b22', bottom: '#0d1440', grid: 'rgb(100 150 255 / 0.09)' };
  #ballGlows = new Map();
  #trails = new WeakMap();
  #effects;
  bricks = new BrickRenderer();

  constructor(canvas, effects) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#effects = effects;
  }

  resize(cssWidth, cssHeight) {
    this.#scale = resizeCanvas(this.#canvas, cssWidth, cssHeight, WORLD.width);
    this.bricks.setScale(this.#scale);
    this.#background = null;
    this.#ballGlows.clear();
  }

  /** Re-reads theme colors; call after the theme changes. */
  refreshColors() {
    const styles = getComputedStyle(document.documentElement);
    const read = (token, fallback) => styles.getPropertyValue(token).trim() || fallback;
    this.#colors = {
      top: read('--playfield-top', this.#colors.top),
      bottom: read('--playfield-bottom', this.#colors.bottom),
      grid: read('--playfield-grid', this.#colors.grid),
    };
    this.#background = null;
  }

  render(engine) {
    const ctx = this.#ctx;
    ctx.setTransform(this.#scale, 0, 0, this.#scale, 0, 0);
    this.#drawBackground(ctx);
    if (!engine.active) return;

    const { powerUps, clock } = engine;
    const effects = this.#effects;
    const { shake } = effects;
    ctx.save();
    ctx.translate(shake.x, shake.y);
    for (const brick of engine.board.bricks) this.bricks.draw(ctx, brick, clock);
    drawGhosts(ctx, effects, this.bricks, clock);
    if (powerUps.isActive('shield')) this.#drawShield(ctx, powerUps.remaining('shield'), clock);
    for (const shot of powerUps.shots) paintLaser(ctx, shot);
    for (const capsule of powerUps.capsules) {
      ctx.save();
      ctx.translate(capsule.x, capsule.y);
      paintCapsule(ctx, capsule, POWERUPS[capsule.type], clock);
      ctx.restore();
    }
    this.#drawPaddle(ctx, engine.paddle, powerUps, clock);
    const color = powerUps.isActive('mega') ? POWERUPS.mega.color : '#22e0ff';
    for (const ball of engine.balls) this.#drawBall(ctx, ball, color);
    drawEffects(ctx, effects);
    ctx.restore();
    drawFlashes(ctx, effects);
  }

  #drawShield(ctx, remaining, time) {
    ctx.save();
    // Blinks during its last seconds so its end is no surprise.
    ctx.globalAlpha = remaining < 3 ? 0.45 + 0.4 * Math.sin(time * 14) : 0.9;
    ctx.fillStyle = 'rgb(255 217 90 / 0.18)';
    ctx.fillRect(0, SHIELD_Y - 4, WORLD.width, 14);
    ctx.strokeStyle = POWERUPS.shield.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= WORLD.width; x += 12) {
      const y = SHIELD_Y + Math.sin(x * 0.05 + time * 7) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  #drawBackground(ctx) {
    this.#background ??= createSprite(WORLD.width, WORLD.height, this.#scale, (layer) => {
      const gradient = layer.createLinearGradient(0, 0, 0, WORLD.height);
      gradient.addColorStop(0, this.#colors.top);
      gradient.addColorStop(1, this.#colors.bottom);
      layer.fillStyle = gradient;
      layer.fillRect(0, 0, WORLD.width, WORLD.height);
      layer.strokeStyle = this.#colors.grid;
      layer.lineWidth = 1;
      layer.beginPath();
      for (let x = 0; x <= WORLD.width; x += 48) {
        layer.moveTo(x, 0);
        layer.lineTo(x, WORLD.height);
      }
      for (let y = 0; y <= WORLD.height; y += 48) {
        layer.moveTo(0, y);
        layer.lineTo(WORLD.width, y);
      }
      layer.stroke();
    });
    ctx.drawImage(this.#background, 0, 0, WORLD.width, WORLD.height);
  }

  #drawPaddle(ctx, paddle, powerUps, time) {
    const { left, y, width, height } = paddle;
    const infected = powerUps.isActive('malware');
    const aura = infected ? POWERUPS.malware.color
      : powerUps.isActive('wide') ? POWERUPS.wide.color : '#22e0ff';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = infected ? 0.35 + 0.2 * Math.sin(time * 12) : 0.22;
    ctx.fillStyle = aura;
    roundedRectPath(ctx, left - 6, y - 5, width + 12, height + 10, height);
    ctx.fill();
    ctx.restore();

    const gradient = ctx.createLinearGradient(left, 0, left + width, 0);
    gradient.addColorStop(0, infected ? '#ff2f6d' : '#22e0ff');
    gradient.addColorStop(0.5, infected ? '#b02a8f' : '#5c9bff');
    gradient.addColorStop(1, infected ? '#ff2f6d' : '#b184ff');
    ctx.fillStyle = gradient;
    roundedRectPath(ctx, left, y, width, height, height / 2);
    ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / 0.75)';
    roundedRectPath(ctx, left + 14, y + 3, width - 28, 3, 1.5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(left + 8, y + height - 7, 4, 4);
    ctx.fillRect(left + width - 12, y + height - 7, 4, 4);
    if (powerUps.isActive('laser')) {
      ctx.fillStyle = POWERUPS.laser.color;
      for (const x of [left + 6, left + width - 18]) {
        roundedRectPath(ctx, x, y - 9, 12, 13, 3);
        ctx.fill();
      }
    }
  }

  #drawBall(ctx, ball, color) {
    let trail = this.#trails.get(ball);
    if (!trail || ball.attached) {
      trail = [];
      this.#trails.set(ball, trail);
    }
    const last = trail.at(-1);
    // Only record movement, so a paused trail stays exactly as it was.
    if (!ball.attached && (!last || last.x !== ball.x || last.y !== ball.y)) {
      trail.push({ x: ball.x, y: ball.y });
      const length = this.#effects.isRich ? TRAIL_LENGTH : SHORT_TRAIL;
      if (trail.length > length) trail.splice(0, trail.length - length);
    }

    let sprite = this.#ballGlows.get(color);
    if (!sprite) {
      sprite = glowSprite(color, this.#scale);
      this.#ballGlows.set(color, sprite);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    for (let index = 0; index < trail.length - 1; index += 1) {
      const strength = (index + 1) / trail.length;
      ctx.globalAlpha = strength * strength * 0.4;
      ctx.beginPath();
      ctx.arc(trail[index].x, trail[index].y, ball.radius * (0.3 + 0.65 * strength), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 0.85;
    const glow = ball.radius * 6;
    ctx.drawImage(sprite, ball.x - glow / 2, ball.y - glow / 2, glow, glow);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, TAU);
    ctx.fill();
  }
}
