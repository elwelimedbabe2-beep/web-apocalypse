/**
 * Power-up artwork, shared by falling capsules, the HUD chips and the guide so
 * the player learns one symbol per power-up.
 */
import { roundedRectPath } from '../utils/canvas-utils.js';
import { TAU } from '../utils/math-utils.js';

function line(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function dot(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

/* Symbols are drawn in a 20x20 box centred on the origin. */
const SYMBOLS = {
  multiball(ctx) {
    dot(ctx, 0, -4.5, 3.4);
    dot(ctx, -4.8, 3.6, 3.4);
    dot(ctx, 4.8, 3.6, 3.4);
  },
  mega(ctx) {
    dot(ctx, 1.5, -1.5, 5.5);
    line(ctx, [[-8, 3], [-3.5, -1]]);
    line(ctx, [[-6, 7.5], [-1, 3.5]]);
    line(ctx, [[0, 8.5], [3, 5.5]]);
  },
  wide(ctx) {
    line(ctx, [[-8, 0], [8, 0]]);
    line(ctx, [[-4.5, -4], [-8.5, 0], [-4.5, 4]]);
    line(ctx, [[4.5, -4], [8.5, 0], [4.5, 4]]);
  },
  laser(ctx) {
    line(ctx, [[-5, -8], [-5, 3]]);
    line(ctx, [[5, -8], [5, 3]]);
    ctx.fillRect(-8, 5, 16, 3.5);
  },
  slow(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.stroke();
    line(ctx, [[0, -5], [0, 0], [4, 2.5]]);
  },
  shield(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(7.5, -5.5);
    ctx.quadraticCurveTo(7.5, 4.5, 0, 8.5);
    ctx.quadraticCurveTo(-7.5, 4.5, -7.5, -5.5);
    ctx.closePath();
    ctx.stroke();
    line(ctx, [[-3, -0.5], [-0.5, 2.5], [3.5, -3]]);
  },
  malware(ctx) {
    line(ctx, [[0, -8.5], [8.5, 7], [-8.5, 7], [0, -8.5]]);
    line(ctx, [[0, -3], [0, 1.5]]);
    dot(ctx, 0, 4.5, 1.2);
  },
};

export function paintPowerIcon(ctx, id, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 22, size / 22);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  SYMBOLS[id](ctx);
  ctx.restore();
}

/**
 * A falling capsule centred on the origin. Rewards are rounded pills; hazards
 * are sharp red diamonds, readable without relying on colour.
 */
export function paintCapsule(ctx, capsule, definition, time) {
  const { width, height } = capsule;
  const pulse = 0.5 + 0.5 * Math.sin(time * 6);
  ctx.save();
  ctx.globalAlpha = 0.18 + pulse * 0.2;
  ctx.fillStyle = definition.color;
  roundedRectPath(ctx, -width / 2 - 5, -height / 2 - 5, width + 10, height + 10, height);
  ctx.fill();
  ctx.globalAlpha = 1;
  if (definition.hazard) {
    ctx.beginPath();
    ctx.moveTo(-width / 2, 0);
    ctx.lineTo(0, -height / 2 - 4);
    ctx.lineTo(width / 2, 0);
    ctx.lineTo(0, height / 2 + 4);
    ctx.closePath();
  } else {
    roundedRectPath(ctx, -width / 2, -height / 2, width, height, height / 2);
  }
  ctx.fillStyle = '#0a1030';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = definition.color;
  ctx.stroke();
  ctx.restore();
  paintPowerIcon(ctx, capsule.type, 0, 0, height - 6, '#ffffff');
}

export function paintLaser(ctx, shot) {
  ctx.fillStyle = 'rgb(255 95 147 / 0.35)';
  roundedRectPath(ctx, shot.x - shot.width, shot.y - 2, shot.width * 2, shot.length + 4, shot.width);
  ctx.fill();
  ctx.fillStyle = '#ffe3ee';
  ctx.fillRect(shot.x - shot.width / 4, shot.y, shot.width / 2, shot.length);
}
