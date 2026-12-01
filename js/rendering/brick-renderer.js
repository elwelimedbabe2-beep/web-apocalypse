/** Draws bricks: cached base sprites plus per-frame overlays. */
import { createSprite, roundedRectPath } from '../utils/canvas-utils.js';
import { clamp, Ease } from '../utils/math-utils.js';
import { PAINTERS, paintCarrier, paintInfection } from './brick-painters.js';

const APPEAR_SECONDS = 0.3;
/** Room around a sprite for strokes. */
const BLEED = 2;

export class BrickRenderer {
  #sprites = new Map();
  #scale = 1;

  setScale(scale) {
    if (scale === this.#scale) return;
    this.#scale = scale;
    this.#sprites.clear();
  }

  #sprite(brick) {
    let sprite = this.#sprites.get(brick.type);
    if (!sprite) {
      const { width, height } = brick;
      sprite = createSprite(width + BLEED * 2, height + BLEED * 2, this.#scale, (ctx) => {
        ctx.translate(BLEED, BLEED);
        PAINTERS[brick.type].base(ctx, width, height, brick.definition.color);
      });
      this.#sprites.set(brick.type, sprite);
    }
    return sprite;
  }

  /**
   * @param {number} time animation clock, frozen while the game is paused
   * @param {{scale?: number, alpha?: number}} [pose] used for dissolving bricks
   */
  draw(ctx, brick, time, { scale = 1, alpha = 1 } = {}) {
    const progress = clamp(1 - brick.appear / APPEAR_SECONDS, 0, 1);
    if (progress <= 0) return;
    const painter = PAINTERS[brick.type];
    const { width, height } = brick;

    ctx.save();
    ctx.translate(brick.centerX, brick.centerY);
    // Entry: grow into place. Hit: a tiny squash that eases back.
    const grow = progress < 1 ? 0.6 + 0.4 * Ease.outBack(progress) : 1 - brick.flash * 0.3;
    ctx.scale(grow * scale, grow * scale);
    ctx.translate(-width / 2, -height / 2);

    if (painter.ghost) {
      ctx.save();
      painter.ghost(ctx, brick, time);
      ctx.restore();
    }

    ctx.globalAlpha = progress * brick.visibility * alpha;
    if (ctx.globalAlpha > 0.01) {
      ctx.drawImage(this.#sprite(brick), -BLEED, -BLEED, width + BLEED * 2, height + BLEED * 2);
      // A dissolving brick keeps its look but drops live indicators.
      if (painter.overlay && brick.alive) {
        ctx.save();
        painter.overlay(ctx, brick, time);
        ctx.restore();
      }
      if (brick.infection && brick.alive) paintInfection(ctx, brick, time);
      if (brick.carrier && brick.alive) paintCarrier(ctx, brick, time);
      if (brick.flash > 0 && brick.alive) {
        ctx.globalAlpha = Math.min(0.75, brick.flash * 4) * brick.visibility;
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, 1, 1, width - 2, height - 2, 7);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
