/** Draws the data held by the effects system. */
import { WORLD } from '../core/game-config.js';
import { Ease, TAU } from '../utils/math-utils.js';
import { MONO_FONT } from './brick-painters.js';

const progressOf = (item) => item.age / item.life;

/** A destroyed brick swells slightly and dissolves. */
export function drawGhosts(ctx, effects, brickRenderer, time) {
  for (const ghost of effects.ghosts) {
    const t = progressOf(ghost);
    brickRenderer.draw(ctx, ghost.brick, time, { scale: 1 + Ease.outCubic(t) * 0.25, alpha: 1 - t });
  }
}

function jaggedPath(ctx, x1, y1, x2, y2, seed, amplitude) {
  const segments = 7;
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / length;
  const ny = (x2 - x1) / length;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let step = 1; step < segments; step += 1) {
    const offset = Math.sin(seed + step * 12.9898) * amplitude;
    ctx.lineTo(
      x1 + ((x2 - x1) * step) / segments + nx * offset,
      y1 + ((y2 - y1) * step) / segments + ny * offset,
    );
  }
  ctx.lineTo(x2, y2);
}

function drawArcs(ctx, effects) {
  for (const arc of effects.arcs) {
    // The bolt re-shapes a few times during its short life.
    const seed = arc.seed + Math.floor(arc.age * 28) * 3.7;
    ctx.globalAlpha = 1 - progressOf(arc) ** 2;
    jaggedPath(ctx, arc.x1, arc.y1, arc.x2, arc.y2, seed, 13);
    ctx.strokeStyle = 'rgb(255 232 74 / 0.45)';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = '#fffbe0';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
}

function drawBeams(ctx, effects) {
  for (const beam of effects.beams) {
    const t = progressOf(beam);
    const reach = Ease.outCubic(Math.min(1, t * 2.2));
    const x = beam.x1 + (beam.x2 - beam.x1) * reach;
    const y = beam.y1 + (beam.y2 - beam.y1) * reach;
    ctx.globalAlpha = 1 - t ** 2;
    jaggedPath(ctx, beam.x1, beam.y1, x, y, beam.age * 9, beam.wave);
    ctx.strokeStyle = beam.color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
}

export function drawEffects(ctx, effects) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'lighter';

  for (const ring of effects.rings) {
    const t = progressOf(ring);
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, Math.max(1, ring.radius * Ease.outCubic(t)), 0, TAU);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = Math.max(0.5, ring.width * (1 - t));
    ctx.stroke();
  }

  const { items, count } = effects.particles;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'ltr';
  for (let index = 0; index < count; index += 1) {
    const particle = items[index];
    const t = particle.age / particle.life;
    ctx.globalAlpha = 1 - t * t;
    ctx.fillStyle = particle.color;
    if (particle.glyph) {
      ctx.font = `700 ${Math.round(particle.size)}px ${MONO_FONT}`;
      ctx.fillText(particle.glyph, particle.x, particle.y);
    } else {
      const size = particle.size * (1 - t * 0.6);
      ctx.fillRect(particle.x - size / 2, particle.y - size / 2, size, size);
    }
  }

  drawArcs(ctx, effects);
  drawBeams(ctx, effects);
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'ltr';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgb(3 6 20 / 0.8)';
  for (const text of effects.texts) {
    const t = progressOf(text);
    ctx.globalAlpha = t < 0.65 ? 1 : (1 - t) / 0.35;
    ctx.font = `800 ${text.chain ? 25 : 20}px ${MONO_FONT}`;
    const y = text.y - Ease.outCubic(t) * 38;
    ctx.strokeText(`+${text.value}`, text.x, y);
    ctx.fillStyle = text.chain ? '#ffd95a' : '#ffffff';
    ctx.fillText(`+${text.value}`, text.x, y);
  }
  ctx.restore();
}

/** Soft full-playfield tint for big moments. */
export function drawFlashes(ctx, effects) {
  for (const flash of effects.flashes) {
    ctx.globalAlpha = flash.strength * (1 - progressOf(flash));
    ctx.fillStyle = flash.color;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  }
  ctx.globalAlpha = 1;
}
