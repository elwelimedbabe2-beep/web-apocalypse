/**
 * Central definition of every brick type. Adding a type means adding an entry
 * here (plus, if it is new, a behaviour and a painter); the engine is unchanged.
 *
 * code        character used in level layouts
 * health      hits needed
 * points      score for destroying it (before combo and difficulty)
 * dropChance  probability of releasing a power-up when destroyed
 * abilities   behaviour ids from brick-behaviors.js with their parameters
 */
const define = (definition) => Object.freeze({
  ...definition,
  abilities: Object.freeze(definition.abilities.map((ability) => Object.freeze(ability))),
});

export const BRICK_TYPES = Object.freeze({
  html: define({
    code: 'H', health: 1, points: 100, color: '#8fb4ff', dropChance: 0.02, abilities: [],
  }),
  css: define({
    code: 'C', health: 2, points: 200, color: '#1fd0ff', dropChance: 0.04, abilities: [],
  }),
  javascript: define({
    code: 'J',
    health: 2,
    points: 300,
    color: '#b46cff',
    dropChance: 0.14,
    abilities: [{
      id: 'mover', minInterval: 2.2, maxInterval: 4.4, warning: 0.75, travel: 0.6, maxStep: 2,
    }],
  }),
  database: define({
    code: 'D', health: 4, points: 500, color: '#17d3b4', dropChance: 0.3, abilities: [],
  }),
  firewall: define({
    code: 'F',
    health: 1,
    points: 400,
    color: '#ff7a33',
    dropChance: 0.25,
    abilities: [{ id: 'shield', charges: 2, recharge: 10, maxRecharges: 1 }],
  }),
  virus: define({
    code: 'V',
    health: 2,
    points: 350,
    color: '#ff2f6d',
    dropChance: 0.22,
    abilities: [{
      id: 'virus',
      firstDelay: 6,
      cooldown: 8,
      infections: 2,
      incubation: 10,
      infectionBonus: 150,
      /** Viruses plus infected bricks alive at once. */
      maxThreats: 6,
      /** New viruses a single level can ever create. */
      maxBirths: 4,
      maxGeneration: 2,
      targets: ['html', 'css', 'javascript'],
      firstAttack: 9,
      attackCooldown: 14,
    }],
  }),
  explosive: define({
    code: 'X',
    health: 1,
    points: 250,
    color: '#ffb52e',
    dropChance: 0.14,
    abilities: [{ id: 'explosive', damage: 2, delay: 0.12 }],
  }),
  electric: define({
    code: 'E',
    health: 2,
    points: 300,
    color: '#ffe84a',
    dropChance: 0.16,
    abilities: [{
      id: 'electric', hitTargets: 2, destroyTargets: 4, damage: 1, delay: 0.09, cooldown: 0.45, maxChain: 5,
    }],
  }),
  invisible: define({
    code: 'I',
    health: 1,
    points: 350,
    color: '#c6ccff',
    dropChance: 0.2,
    abilities: [{
      id: 'phasing', visible: 3.8, fadeOut: 0.9, hidden: 2.2, fadeIn: 0.6,
    }],
  }),
  regeneration: define({
    code: 'R',
    health: 2,
    points: 400,
    color: '#3fe58c',
    dropChance: 0.2,
    abilities: [{ id: 'regeneration', cooldown: 6, charges: 3, perBrickLimit: 2 }],
  }),
});
