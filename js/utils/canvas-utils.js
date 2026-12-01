/** Largest size with the given aspect ratio that fits inside a box. */
export function containSize(boxWidth, boxHeight, aspect) {
  const width = Math.max(0, Math.min(boxWidth, boxHeight * aspect));
  return { width, height: width / aspect };
}

/**
 * Sizes a canvas backing store for the current display density.
 * Returns the factor that maps logical units to backing-store pixels, so game
 * coordinates never depend on how large the canvas appears on screen.
 */
export function resizeCanvas(canvas, cssWidth, cssHeight, logicalWidth, maxPixelRatio = 2) {
  const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, maxPixelRatio);
  const width = Math.max(1, Math.round(cssWidth * pixelRatio));
  const height = Math.max(1, Math.round(cssHeight * pixelRatio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  return width / logicalWidth;
}

/** Path for a rectangle with chamfered or rounded corners. */
export function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/** Off-screen canvas used to cache expensive drawings (gradients, glows). */
export function createSprite(width, height, scale, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  draw(ctx);
  return canvas;
}
