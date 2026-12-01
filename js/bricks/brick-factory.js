/** The single place where bricks are created. */
import { Brick } from '../entities/brick.js';
import { cellRect } from './brick-board.js';
import { BEHAVIORS } from './brick-behaviors.js';
import { BRICK_TYPES } from './brick-types.js';

export class BrickFactory {
  #types;
  #behaviors;
  #nextId = 0;

  constructor({ types = BRICK_TYPES, behaviors = BEHAVIORS } = {}) {
    this.#types = types;
    this.#behaviors = behaviors;
  }

  createFromCode(code, column, row, options) {
    const type = Object.keys(this.#types).find((key) => this.#types[key].code === code);
    if (!type) throw new Error(`Unknown brick code: ${code}`);
    return this.create(type, column, row, options);
  }

  create(type, column, row, { carrier = false } = {}) {
    const definition = this.#types[type];
    if (!definition) throw new Error(`Unknown brick type: ${type}`);
    const brick = new Brick({
      id: ++this.#nextId, type, definition, column, row, ...cellRect(column, row),
    });
    brick.carrier = carrier;
    brick.abilities = definition.abilities.map(({ id, ...params }) => {
      const behavior = this.#behaviors[id];
      if (!behavior) throw new Error(`Unknown brick behaviour: ${id}`);
      return { id, behavior, params, state: behavior.create?.(brick, params) ?? {} };
    });
    return brick;
  }
}
