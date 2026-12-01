/** The bricks of one level, indexed by grid cell for neighbour queries. */
import { GRID } from '../core/game-config.js';

const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const AROUND = [...ORTHOGONAL, [1, 1], [1, -1], [-1, 1], [-1, -1]];

const cellKey = (column, row) => `${column},${row}`;

export function cellRect(column, row) {
  return {
    x: GRID.left + column * (GRID.cellWidth + GRID.gap),
    y: GRID.top + row * (GRID.cellHeight + GRID.gap),
    width: GRID.cellWidth,
    height: GRID.cellHeight,
  };
}

export class BrickBoard {
  #cells = new Map();
  /** Cells claimed by a brick that is on its way there. */
  #reserved = new Set();

  constructor(bricks = []) {
    this.bricks = [];
    for (const brick of bricks) this.add(brick);
  }

  add(brick) {
    this.bricks.push(brick);
    this.#cells.set(cellKey(brick.column, brick.row), brick);
  }

  remove(brick) {
    const index = this.bricks.indexOf(brick);
    if (index === -1) return;
    this.bricks.splice(index, 1);
    this.#cells.delete(cellKey(brick.column, brick.row));
    if (brick.reservation) this.release(brick);
  }

  at(column, row) {
    return this.#cells.get(cellKey(column, row)) ?? null;
  }

  isFree(column, row) {
    const key = cellKey(column, row);
    return column >= 0 && column < GRID.columns && row >= 0
      && !this.#cells.has(key) && !this.#reserved.has(key);
  }

  /** Claims a free cell so that no other brick can move into it. */
  reserve(brick, column, row) {
    if (!this.isFree(column, row)) return false;
    this.release(brick);
    this.#reserved.add(cellKey(column, row));
    brick.reservation = { column, row };
    return true;
  }

  release(brick) {
    if (!brick.reservation) return;
    this.#reserved.delete(cellKey(brick.reservation.column, brick.reservation.row));
    brick.reservation = null;
  }

  /** Moves a brick into the cell it reserved. */
  occupyReservation(brick) {
    if (!brick.reservation) return;
    const { column, row } = brick.reservation;
    this.release(brick);
    this.#cells.delete(cellKey(brick.column, brick.row));
    brick.column = column;
    brick.row = row;
    this.#cells.set(cellKey(column, row), brick);
  }

  /** Bricks in adjacent cells; diagonal cells are included on request. */
  neighbors(brick, { diagonal = false } = {}) {
    const found = [];
    for (const [dx, dy] of diagonal ? AROUND : ORTHOGONAL) {
      const other = this.at(brick.column + dx, brick.row + dy);
      if (other) found.push(other);
    }
    return found;
  }

  get remainingRequired() {
    return this.bricks.reduce((count, brick) => count + (brick.definition.required === false ? 0 : 1), 0);
  }
}
