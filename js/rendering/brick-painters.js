/**
 * How each brick type looks. `base` is drawn once into a cached sprite;
 * `overlay` is drawn every frame for anything that changes (damage, motion,
 * shields). Both draw in brick-local coordinates: (0, 0) to (width, height).
 * Each type has its own pattern and symbol, so colour is never the only cue.
 */
import { roundedRectPath } from '../utils/canvas-utils.js';
import { TAU } from '../utils/math-utils.js';

export const MONO_FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Rounded glass slab shared by all types. */
export function paintShell(ctx, width, height, color, { fill = 0.3, radius = 7 } = {}) {
  roundedRectPath(ctx, 1, 1, width - 2, height - 2, radius);
  ctx.fillStyle = '#0a1030';
  ctx.fill();
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.globalAlpha = fill;
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
}

export function paintLabel(ctx, text, x, y, color = '#ffffff', size = 17) {
  ctx.font = `700 ${size}px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'ltr';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 1);
}

function strokePath(ctx, points, color, width = 2) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function clipShell(ctx, width, height) {
  roundedRectPath(ctx, 2, 2, width - 4, height - 4, 6);
  ctx.clip();
}

/** Small dots showing the hits left. */
function healthPips(ctx, brick, color) {
  const size = 5;
  const gap = 4;
  const total = brick.maxHealth * (size + gap) - gap;
  let x = (brick.width - total) / 2;
  for (let index = 0; index < brick.maxHealth; index += 1) {
    ctx.fillStyle = index < brick.health ? color : 'rgb(255 255 255 / 0.18)';
    ctx.fillRect(x, brick.height - 8, size, 3);
    x += size + gap;
  }
}

/** Jagged fractures that grow with the damage taken. */
function cracks(ctx, brick) {
  const damage = brick.maxHealth - brick.health;
  if (damage <= 0) return;
  const { width: w, height: h } = brick;
  const lines = [
    [[w * 0.18, 2], [w * 0.27, h * 0.42], [w * 0.2, h * 0.6], [w * 0.31, h - 3]],
    [[w * 0.82, h - 2], [w * 0.73, h * 0.55], [w * 0.8, h * 0.4], [w * 0.7, 3]],
    [[2, h * 0.45], [w * 0.14, h * 0.55], [w * 0.22, h * 0.42], [w * 0.36, h * 0.52]],
  ];
  for (let index = 0; index < Math.min(damage, lines.length); index += 1) {
    strokePath(ctx, lines[index], 'rgb(2 4 14 / 0.9)', 3);
    strokePath(ctx, lines[index], 'rgb(255 255 255 / 0.75)', 1);
  }
}

const html = {
  /* Wireframe structure: tag brackets and the element name. */
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.22 });
    strokePath(ctx, [[15, 11], [8, height / 2], [15, height - 11]], color);
    strokePath(ctx, [[width - 15, 11], [width - 8, height / 2], [width - 15, height - 11]], color);
    paintLabel(ctx, 'HTML', width / 2, height / 2, '#ffffff', 15);
  },
};

const css = {
  /* Styled surface: diagonal stripes and a rule block. */
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.55 });
    ctx.save();
    clipShell(ctx, width, height);
    ctx.globalAlpha = 0.28;
    for (let x = -height; x < width; x += 14) {
      strokePath(ctx, [[x, height], [x + height, 0]], '#bff4ff', 4);
    }
    ctx.restore();
    paintLabel(ctx, '{CSS}', width / 2, height / 2 - 3, '#ffffff', 16);
  },
  overlay(ctx, brick) {
    healthPips(ctx, brick, '#bff4ff');
    if (brick.health >= brick.maxHealth) return;
    // The style breaks: a displaced slice and fractures.
    ctx.fillStyle = 'rgb(4 8 28 / 0.55)';
    ctx.fillRect(3, brick.height * 0.62, brick.width * 0.45, 4);
    ctx.fillRect(brick.width * 0.5, brick.height * 0.2, brick.width * 0.46, 3);
    cracks(ctx, brick);
  },
};

const javascript = {
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.5 });
    paintLabel(ctx, 'JS', width / 2, height / 2 - 3, '#ffffff', 18);
    ctx.globalAlpha = 0.7;
    for (const [x, direction] of [[12, -1], [width - 12, 1]]) {
      strokePath(ctx, [[x - direction * 4, 11], [x + direction * 3, height / 2 - 2], [x - direction * 4, height - 15]], '#e9d5ff');
    }
    ctx.globalAlpha = 1;
  },
  overlay(ctx, brick, time) {
    healthPips(ctx, brick, '#e9d5ff');
    cracks(ctx, brick);
    const state = brick.ability('mover');
    if (!state || state.phase === 'idle') return;
    const { width, height } = brick;
    const side = state.direction > 0 ? width : 0;
    if (state.phase === 'warning') {
      // Blinking arrow on the side it is about to jump towards.
      ctx.globalAlpha *= 0.55 + 0.45 * Math.sin(time * 22);
      ctx.beginPath();
      ctx.moveTo(side + state.direction * 12, height / 2);
      ctx.lineTo(side - state.direction * 2, 6);
      ctx.lineTo(side - state.direction * 2, height - 6);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    } else {
      const back = state.direction > 0 ? 0 : width;
      ctx.globalAlpha *= 0.5 * (1 - state.progress);
      for (const y of [9, height / 2, height - 9]) {
        strokePath(ctx, [[back - state.direction * 4, y], [back - state.direction * 28, y]], brick.definition.color, 3);
      }
    }
  },
};

const database = {
  /* Stacked storage platters. */
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.28, radius: 12 });
    ctx.globalAlpha = 0.55;
    for (const y of [10, 19]) {
      ctx.beginPath();
      ctx.ellipse(width / 2, y, width / 2 - 8, 4, 0, 0, Math.PI);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    paintLabel(ctx, 'DB', width / 2, height / 2 - 4, '#ffffff', 16);
  },
  overlay(ctx, brick) {
    // Remaining data as a segmented bar.
    const segment = (brick.width - 14) / brick.maxHealth;
    for (let index = 0; index < brick.maxHealth; index += 1) {
      ctx.fillStyle = index < brick.health ? '#7fffe6' : 'rgb(255 255 255 / 0.14)';
      ctx.fillRect(7 + index * segment, brick.height - 11, segment - 3, 6);
    }
    cracks(ctx, brick);
  },
};

const firewall = {
  /* A literal wall with a flame. */
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.45, radius: 4 });
    ctx.save();
    clipShell(ctx, width, height);
    ctx.globalAlpha = 0.5;
    const course = height / 3;
    for (let row = 0; row < 3; row += 1) {
      strokePath(ctx, [[0, row * course], [width, row * course]], '#ffd2b0', 1);
      for (let x = row % 2 ? 10 : 24; x < width; x += 28) {
        strokePath(ctx, [[x, row * course], [x, (row + 1) * course]], '#ffd2b0', 1);
      }
    }
    ctx.restore();
    ctx.beginPath();
    const cx = width / 2;
    ctx.moveTo(cx, 6);
    ctx.bezierCurveTo(cx + 13, 16, cx + 12, 31, cx, 31);
    ctx.bezierCurveTo(cx - 12, 31, cx - 12, 20, cx - 5, 15);
    ctx.bezierCurveTo(cx - 3, 22, cx + 3, 18, cx, 6);
    ctx.fillStyle = '#fff1d6';
    ctx.fill();
  },
  overlay(ctx, brick, time) {
    const state = brick.ability('shield');
    const params = brick.abilities.find((entry) => entry.id === 'shield').params;
    const { width, height } = brick;
    if (state.charges > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4 + brick.column);
      roundedRectPath(ctx, -3, -3, width + 6, height + 6, 12);
      ctx.fillStyle = `rgb(255 150 70 / ${0.1 + pulse * 0.08 + state.ripple * 0.5})`;
      ctx.fill();
      ctx.lineWidth = state.charges > 1 ? 3 : 1.6;
      ctx.strokeStyle = state.charges > 1 ? '#ffd59a' : '#ff9b5c';
      ctx.setLineDash(state.charges > 1 ? [] : [9, 5]);
      ctx.lineDashOffset = -time * 24;
      ctx.stroke();
      ctx.setLineDash([]);
      for (let index = 0; index < state.charges; index += 1) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(6 + index * 8, 5, 5, 5);
      }
    } else if (state.recharges < params.maxRecharges) {
      ctx.fillStyle = '#ffd59a';
      ctx.fillRect(7, height - 6, (width - 14) * Math.min(1, state.timer / params.recharge), 2.5);
    }
    if (state.ripple > 0) {
      const spread = (0.45 - state.ripple) * 30;
      ctx.globalAlpha *= state.ripple / 0.45;
      roundedRectPath(ctx, -spread, -spread, width + spread * 2, height + spread * 2, 14);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffe3bd';
      ctx.stroke();
    }
  },
};

const virus = {
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.25, radius: 14 });
  },
  overlay(ctx, brick, time) {
    const state = brick.ability('virus');
    const params = brick.abilities.find((entry) => entry.id === 'virus').params;
    const cx = brick.width / 2;
    const cy = brick.height / 2;
    // The organism breathes, turns and shifts colour as it ages.
    const hue = 342 - 42 * (0.5 + 0.5 * Math.sin(state.age * 0.8 + brick.column));
    const color = `hsl(${hue} 100% 64%)`;
    const spikes = 8 + state.generation * 2;
    const core = 8 + Math.sin(time * 5 + brick.row) * 1.2;
    for (let index = 0; index < spikes; index += 1) {
      const angle = (index / spikes) * TAU + time * 0.9;
      const reach = core + 6 + Math.sin(time * 7 + index * 2) * 2;
      const tip = [cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach];
      strokePath(ctx, [[cx, cy], tip], color, 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, core, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#12030c';
    for (const [dx, dy, radius] of [[-3, -2, 2.4], [3.4, 1, 1.9], [-1, 3.6, 1.4]]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, radius, 0, TAU);
      ctx.fill();
    }
    if (state.infections > 0) {
      // Countdown to the next infection.
      const wait = state.timer > params.cooldown ? params.firstDelay : params.cooldown;
      const charge = 1 - Math.min(1, Math.max(0, state.timer / wait));
      ctx.fillStyle = charge > 0.75 ? '#ffffff' : color;
      ctx.fillRect(7, brick.height - 6, 18 * charge, 2.5);
    }
    healthPips(ctx, brick, '#ffd0e0');
    cracks(ctx, brick);
  },
};

const explosive = {
  /* Hazard chevrons around a charged core. */
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.2 });
    ctx.save();
    clipShell(ctx, width, height);
    ctx.globalAlpha = 0.75;
    for (const offset of [0, width - 22]) {
      for (let x = offset - height; x < offset + 22; x += 12) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(offset, 0, 22, height);
        ctx.clip();
        strokePath(ctx, [[x, height], [x + height, 0]], color, 5);
        ctx.restore();
      }
    }
    ctx.restore();
  },
  overlay(ctx, brick, time) {
    const cx = brick.width / 2;
    const cy = brick.height / 2;
    const pulse = 0.5 + 0.5 * Math.sin(time * 6 + brick.column * 1.7);
    ctx.fillStyle = `rgb(255 120 40 / ${0.25 + pulse * 0.3})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 13 + pulse * 2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * TAU - Math.PI / 2;
      const radius = index % 2 ? 5.5 : 11 + pulse;
      ctx[index ? 'lineTo' : 'moveTo'](cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff3cf';
    ctx.fill();
  },
};

const electric = {
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.22 });
    const cx = width / 2;
    ctx.beginPath();
    ctx.moveTo(cx + 4, 5);
    ctx.lineTo(cx - 10, height / 2 + 2);
    ctx.lineTo(cx - 1, height / 2 + 2);
    ctx.lineTo(cx - 5, height - 5);
    ctx.lineTo(cx + 10, height / 2 - 3);
    ctx.lineTo(cx + 1, height / 2 - 3);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  },
  overlay(ctx, brick, time) {
    const { width, height } = brick;
    // Small arcs that jump a few times per second.
    const frame = Math.floor(time * 12) + brick.column * 5 + brick.row * 3;
    for (const [from, to] of [[6, width * 0.34], [width * 0.66, width - 6]]) {
      const points = [];
      for (let step = 0; step <= 4; step += 1) {
        const jitter = Math.sin((frame + step * 7 + from) * 12.9898) * 6;
        points.push([from + ((to - from) * step) / 4, height / 2 + (step % 4 ? jitter : 0)]);
      }
      strokePath(ctx, points, 'rgb(255 250 200 / 0.8)', 1.4);
    }
    healthPips(ctx, brick, '#fff6b0');
    cracks(ctx, brick);
  },
};

const invisible = {
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.3, radius: 16 });
    const cx = width / 2;
    const cy = height / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 17, cy);
    ctx.quadraticCurveTo(cx, cy - 16, cx + 17, cy);
    ctx.quadraticCurveTo(cx, cy + 16, cx - 17, cy);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  },
  /** Drawn at full strength even while the brick is hidden. */
  ghost(ctx, brick, time) {
    if (brick.visibility >= 0.999) return;
    ctx.globalAlpha = (1 - brick.visibility) * 0.38;
    roundedRectPath(ctx, 2, 2, brick.width - 4, brick.height - 4, 15);
    ctx.setLineDash([4, 7]);
    ctx.lineDashOffset = -time * 14;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = brick.definition.color;
    ctx.stroke();
    ctx.setLineDash([]);
  },
};

const regeneration = {
  base(ctx, width, height, color) {
    paintShell(ctx, width, height, color, { fill: 0.28 });
    const cx = width / 2;
    const cy = height / 2 - 2;
    ctx.fillStyle = '#d6ffe8';
    ctx.fillRect(cx - 3.5, cy - 11, 7, 22);
    ctx.fillRect(cx - 11, cy - 3.5, 22, 7);
  },
  overlay(ctx, brick, time) {
    const state = brick.ability('regeneration');
    const params = brick.abilities.find((entry) => entry.id === 'regeneration').params;
    const cx = brick.width / 2;
    const cy = brick.height / 2 - 2;
    if (state.charges > 0) {
      const progress = 1 - Math.min(1, Math.max(0, state.timer / params.cooldown));
      ctx.beginPath();
      ctx.arc(cx, cy, 14, -Math.PI / 2, -Math.PI / 2 + TAU * progress);
      ctx.strokeStyle = brick.definition.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      const wave = (time * 0.6) % 1;
      ctx.globalAlpha *= (1 - wave) * 0.6;
      roundedRectPath(ctx, -wave * 6, -wave * 6, brick.width + wave * 12, brick.height + wave * 12, 12);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = brick.visibility;
    }
    // Repair charges left.
    for (let index = 0; index < params.charges; index += 1) {
      ctx.fillStyle = index < state.charges ? '#b8ffd6' : 'rgb(255 255 255 / 0.15)';
      ctx.fillRect(6, 7 + index * 8, 4, 5);
    }
    healthPips(ctx, brick, '#b8ffd6');
    cracks(ctx, brick);
  },
};

export const PAINTERS = Object.freeze({
  html, css, javascript, database, firewall, virus, explosive, electric, invisible, regeneration,
});

/** Corruption drawn over any brick that a virus has infected. */
export function paintInfection(ctx, brick, time) {
  const { width, height, infection } = brick;
  const pulse = 0.5 + 0.5 * Math.sin(time * 6 + brick.column);
  ctx.save();
  clipShell(ctx, width, height);
  ctx.fillStyle = `rgb(255 30 100 / ${0.18 + pulse * 0.16})`;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ff2f6d';
  for (let index = 0; index < 6; index += 1) {
    const x = ((index * 37 + brick.id * 13) % (width - 10)) + 5;
    const y = ((index * 23 + brick.id * 7) % (height - 10)) + 5;
    ctx.beginPath();
    ctx.arc(x, y, 2 + Math.sin(time * 4 + index) * 1.2, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  roundedRectPath(ctx, 0, 0, width, height, 8);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ff2f6d';
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = time * 18;
  ctx.stroke();
  ctx.setLineDash([]);
  // Draining bar: time left before it becomes a virus.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(4, 1, (width - 8) * Math.max(0, infection.timer / infection.duration), 3);
}

/** Marks a brick that is guaranteed to release a power-up. */
export function paintCarrier(ctx, brick, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + brick.column + brick.row);
  const x = brick.width - 9;
  ctx.fillStyle = `rgb(255 217 90 / ${0.35 + pulse * 0.35})`;
  ctx.beginPath();
  ctx.arc(x, 8, 7 + pulse * 2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff4c2';
  roundedRectPath(ctx, x - 3, 3, 6, 10, 3);
  ctx.fill();
}
