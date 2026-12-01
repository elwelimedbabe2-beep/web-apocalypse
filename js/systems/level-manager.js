/** Turns level data into brick boards. Knows nothing about individual types. */
import { BrickBoard } from '../bricks/brick-board.js';
import { GRID } from '../core/game-config.js';

export class LevelManager {
  #levels;
  #factory;

  constructor(levels, factory) {
    this.#levels = levels;
    this.#factory = factory;
  }

  get count() {
    return this.#levels.length;
  }

  get(index) {
    const level = this.#levels[index];
    if (!level) throw new RangeError(`No level at index ${index}`);
    return level;
  }

  createBrick(type, column, row) {
    return this.#factory.create(type, column, row);
  }

  /**
   * Layout rows are strings of brick codes; "." is an empty cell. A lowercase
   * code marks a brick that is guaranteed to carry a power-up.
   */
  build(index) {
    const board = new BrickBoard();
    this.get(index).layout.forEach((line, row) => {
      if (line.length !== GRID.columns) {
        throw new Error(`Level ${index + 1} row ${row + 1} must have ${GRID.columns} cells`);
      }
      [...line].forEach((code, column) => {
        if (code === '.') return;
        const carrier = code !== code.toUpperCase();
        const brick = this.#factory.createFromCode(code.toUpperCase(), column, row, { carrier });
        // Entry animation sweeps down the board.
        brick.appear = 1 + row * 0.12 + column * 0.03;
        board.add(brick);
      });
    });
    return board;
  }
}
