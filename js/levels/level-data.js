/**
 * Level layouts. Each row has 8 cells; "." is empty and letters are brick codes
 * from brick-types.js:
 *   H html   C css        J javascript  D database      F firewall
 *   V virus  X explosive  E electric    I invisible     R regeneration
 * A lowercase letter marks a brick that always releases a power-up.
 * `speed` is the ball speed in world units per second at normal difficulty.
 */
const define = (level) => Object.freeze({ ...level, layout: Object.freeze(level.layout) });

export const LEVELS = Object.freeze([
  define({
    id: 'html',
    speed: 420,
    layout: [
      '.HHHHHH.',
      'HHHHHHHH',
      'HH.hH.HH',
      'HHHHHHHH',
      '.h.HH.h.',
    ],
  }),
  define({
    id: 'css',
    speed: 440,
    layout: [
      'CCCCCCCC',
      'H.CCCC.H',
      'HHc..cHH',
      '.CHHHHC.',
      'HH.hh.HH',
    ],
  }),
  define({
    id: 'javascript',
    speed: 455,
    layout: [
      'CCHHHHCC',
      '.J..J...',
      'HHXhhXHH',
      '..J..J..',
      'CHCHHCHC',
      '.J....J.',
    ],
  }),
  define({
    id: 'database',
    speed: 465,
    layout: [
      'DDD..DDD',
      'DEHhhHED',
      '.CDXXDC.',
      'HHDDDDHH',
      '.J.RR.J.',
      'HcHHHHcH',
    ],
  }),
  define({
    id: 'security',
    speed: 475,
    layout: [
      'FFDRRDFF',
      'HHVHHVHH',
      'CHHhhHHC',
      '.FXFFXF.',
      '..J..J..',
      'HhHVHHhH',
    ],
  }),
  define({
    id: 'collapse',
    speed: 490,
    layout: [
      'DFRVVRFD',
      'EXChhCXE',
      'I.ICCI.I',
      '.J..J...',
      'FHXHHXHF',
      'CEHRRHEC',
      '.I.J..I.',
    ],
  }),
]);
