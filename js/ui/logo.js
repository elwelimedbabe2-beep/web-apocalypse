/**
 * Original WEB APOCALYPSE identity, generated as inline SVG: a breached hexagon
 * core with an energy ball, plus a custom angular lettering drawn as paths so
 * the logo looks identical on every device without downloading a font.
 */
const GLYPHS = Object.freeze({
  W: 'M0 0L2.2 14L5 6L7.8 14L10 0',
  E: 'M10 0H2L0 2V12L2 14H10M0 7H8',
  B: 'M0 14V0H8L10 2V5L8 7H0M8 7L10 9V12L8 14H0',
  A: 'M0 14V4L4 0H6L10 4V14M0 9H10',
  P: 'M0 14V0H8L10 2V6L8 8H0',
  O: 'M2 0H8L10 2V12L8 14H2L0 12V2Z',
  C: 'M10 2L8 0H2L0 2V12L2 14H8L10 12',
  L: 'M0 0V14H10',
  Y: 'M0 0L5 7L10 0M5 7V14',
  S: 'M10 2L8 0H2L0 2V5L2 7H8L10 9V12L8 14H2L0 12',
});

const GLYPH_ADVANCE = 14;
let instanceCount = 0;

function word(text, x, y, scale, className) {
  const letters = [...text]
    .map((letter, index) => `<path d="${GLYPHS[letter]}" transform="translate(${index * GLYPH_ADVANCE} 0)"/>`)
    .join('');
  return `<g class="${className}" transform="translate(${x} ${y}) scale(${scale})">${letters}</g>`;
}

function wordWidth(text, scale) {
  return (text.length * GLYPH_ADVANCE - 4) * scale;
}

function gradients(id) {
  return `<defs>
    <linearGradient id="${id}-main" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" class="logo-stop-a"/><stop offset="0.55" class="logo-stop-b"/><stop offset="1" class="logo-stop-c"/>
    </linearGradient>
    <radialGradient id="${id}-orb">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.45" class="logo-stop-a"/><stop offset="1" class="logo-stop-a" stop-opacity="0"/>
    </radialGradient>
  </defs>`;
}

function emblemShapes(id) {
  return `
    <path class="logo-ring" d="M50 3L91 26.5V73.5L50 97L9 73.5V26.5Z" fill="none" stroke="url(#${id}-main)" stroke-width="3.5" stroke-linejoin="round" stroke-dasharray="104 7 52 7"/>
    <path d="M50 12L83 31V69L50 88L17 69V31Z" fill="url(#${id}-main)" opacity="0.12"/>
    <g fill="url(#${id}-main)">
      <path d="M25 33H45V43H25Z"/>
      <path d="M49 33H62L58 38L63 43H49Z"/>
      <path d="M69 31L76 33L74 43L66 41Z" opacity="0.8"/>
      <path d="M31 47H51V57H31Z" opacity="0.75"/>
      <path d="M55 48L63 46L61 56L56 55Z" opacity="0.55"/>
    </g>
    <path class="logo-crack" d="M67 22L59 38L66 45L57 62" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M33 76L58 60" stroke="url(#${id}-main)" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
    <circle cx="61" cy="58" r="12" fill="url(#${id}-orb)"/>
    <circle cx="61" cy="58" r="4.6" fill="#ffffff"/>
    <path d="M30 80H62" stroke="url(#${id}-main)" stroke-width="5" stroke-linecap="round"/>`;
}

export function emblemSvg() {
  const id = `logo-${++instanceCount}`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${gradients(id)}${emblemShapes(id)}</svg>`;
}

export function wordmarkSvg() {
  const id = `logo-${++instanceCount}`;
  const topScale = 0.72;
  const topWidth = wordWidth('WEB', topScale);
  const mainWidth = wordWidth('APOCALYPSE', 1);
  const width = mainWidth + 8;
  const topX = (width - topWidth) / 2;
  return `<svg viewBox="0 0 ${width} 34" aria-hidden="true" focusable="false">${gradients(id)}
    <g fill="none" stroke-linejoin="miter" stroke-linecap="square">
      ${word('WEB', topX, 2, topScale, 'logo-word logo-word--top')}
      <path class="logo-rule" d="M4 7H${topX - 5}M${topX + topWidth + 5} 7H${width - 4}"/>
      <g stroke="url(#${id}-main)">${word('APOCALYPSE', 4, 17, 1, 'logo-word logo-word--main')}</g>
    </g>
  </svg>`;
}

/** Fills every [data-logo] placeholder inside `root`. */
export function mountLogos(root) {
  for (const element of root.querySelectorAll('[data-logo]')) {
    element.innerHTML = element.dataset.logo === 'wordmark' ? wordmarkSvg() : emblemSvg();
  }
}
