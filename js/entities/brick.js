/** Visibility below this value makes a brick intangible. */
export const SOLID_VISIBILITY = 0.45;

/**
 * State of one brick. Behaviour is composed from ability objects (see
 * bricks/brick-behaviors.js); each ability keeps its private data in its own
 * `state` object.
 */
export class Brick {
  constructor({ id, type, definition, column, row, x, y, width, height }) {
    this.id = id;
    this.type = type;
    this.definition = definition;
    this.column = column;
    this.row = row;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.maxHealth = definition.health;
    this.health = definition.health;
    this.points = definition.points;
    this.alive = true;
    this.visibility = 1;
    /** Seconds of "just got hit" highlight remaining. */
    this.flash = 0;
    /** Seconds left before the entry animation of this brick starts and ends. */
    this.appear = 1;
    /** @type {{id: string, behavior: object, params: object, state: object}[]} */
    this.abilities = [];
    /** Set by a virus: { timer, duration, generation }. */
    this.infection = null;
    /** True when this brick is guaranteed to release a power-up. */
    this.carrier = false;
    /** Grid cell claimed by a moving brick. */
    this.reservation = null;
  }

  /** Private state of one ability, or undefined when the brick lacks it. */
  ability(id) {
    return this.abilities.find((entry) => entry.id === id)?.state;
  }

  get centerX() {
    return this.x + this.width / 2;
  }

  get centerY() {
    return this.y + this.height / 2;
  }

  get isSolid() {
    return this.alive && this.visibility >= SOLID_VISIBILITY;
  }
}
