/**
 * The illustrated lists on the "How to play" screen. Previews use the same
 * painters as the game, so the guide can never drift from what is played.
 */
import { CAPSULE } from '../core/game-config.js';
import { BrickRenderer } from '../rendering/brick-renderer.js';
import { paintCapsule } from '../rendering/power-icons.js';
import { resizeCanvas } from '../utils/canvas-utils.js';

const PREVIEW = Object.freeze({ width: 95, height: 54, margin: 8 });
const PREVIEW_CLOCK = 1.35;

/** Creates a list entry whose texts are filled in by the translation system. */
export function codexEntry(canvas, nameKey, descriptionKey) {
  const item = document.createElement('li');
  item.className = 'codex__item';
  const body = document.createElement('div');
  const name = document.createElement('h3');
  name.className = 'codex__name';
  name.dataset.i18n = nameKey;
  const description = document.createElement('p');
  description.className = 'codex__text';
  description.dataset.i18n = descriptionKey;
  body.append(name, description);
  item.append(canvas, body);
  return item;
}

export function previewCanvas(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.className = 'codex__preview';
  canvas.setAttribute('aria-hidden', 'true');
  const scale = resizeCanvas(canvas, width, height, width);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  draw(ctx, scale);
  return canvas;
}

export function mountBrickCodex(list, { types, factory }) {
  const renderer = new BrickRenderer();
  list.replaceChildren(...Object.keys(types).map((type) => {
    const brick = factory.create(type, 0, 0);
    brick.appear = 0;
    const canvas = previewCanvas(PREVIEW.width, PREVIEW.height, (ctx, scale) => {
      renderer.setScale(scale);
      ctx.translate(PREVIEW.margin - brick.x, PREVIEW.margin - brick.y);
      renderer.draw(ctx, brick, PREVIEW_CLOCK);
    });
    return codexEntry(canvas, `bricks.${type}.name`, `bricks.${type}.description`);
  }));
}

export function mountPowerUpCodex(list, powerUps) {
  list.replaceChildren(...Object.entries(powerUps).map(([id, definition]) => {
    const canvas = previewCanvas(PREVIEW.width, PREVIEW.height, (ctx) => {
      ctx.translate(PREVIEW.width / 2, PREVIEW.height / 2);
      ctx.scale(1.35, 1.35);
      paintCapsule(ctx, { type: id, width: CAPSULE.width, height: CAPSULE.height }, definition, 0);
    });
    return codexEntry(canvas, `powerups.${id}.name`, `powerups.${id}.description`);
  }));
}
