/**
 * The only path by which bricks lose health. Behaviours can filter incoming
 * damage and react to hits and destruction. Chain reactions are queued with a
 * short delay instead of recursing, which keeps them readable on screen and
 * guarantees they terminate: a destroyed brick can never be damaged again.
 */
const FLASH_SECONDS = 0.18;
const MAX_QUEUED = 256;

export class DamageSystem {
  #queue = [];
  #world;

  /** @param {object} world shared context handed to every behaviour hook */
  constructor(world) {
    this.#world = world;
  }

  get pendingCount() {
    return this.#queue.length;
  }

  /**
   * @param {import('../entities/brick.js').Brick} brick
   * @param {{source: string, amount: number, chainDepth?: number}} hit
   * @returns {'ignored'|'blocked'|'damaged'|'destroyed'}
   */
  damage(brick, hit) {
    if (!brick.alive) return 'ignored';
    const { events, scoring } = this.#world;
    let incoming = { chainDepth: 0, ...hit };

    for (const { behavior, state, params } of brick.abilities) {
      if (!behavior.filterDamage) continue;
      incoming = behavior.filterDamage(brick, incoming, { state, params, world: this.#world });
      if (!incoming) {
        events.emit('brick:blocked', { brick, hit });
        return 'blocked';
      }
    }

    brick.health -= incoming.amount;
    brick.flash = FLASH_SECONDS;
    if (brick.health <= 0) {
      this.#destroy(brick, incoming);
      return 'destroyed';
    }

    scoring.brickHit(brick);
    events.emit('brick:hit', { brick, hit: incoming });
    this.#runHook('onHit', brick, incoming);
    return 'damaged';
  }

  /** Delivers a hit after `delay` seconds of game time. */
  schedule(brick, hit, delay) {
    if (this.#queue.length < MAX_QUEUED) this.#queue.push({ brick, hit, delay });
  }

  update(dt) {
    if (this.#queue.length === 0) return;
    const due = [];
    this.#queue = this.#queue.filter((entry) => {
      entry.delay -= dt;
      if (entry.delay > 0) return true;
      due.push(entry);
      return false;
    });
    for (const { brick, hit } of due) this.damage(brick, hit);
  }

  clear() {
    this.#queue = [];
  }

  #destroy(brick, hit) {
    const { events, board, scoring } = this.#world;
    brick.health = 0;
    brick.alive = false;
    board.remove(brick);
    // A purge spends energy, so it must not immediately refill it.
    const points = scoring.brickDestroyed(brick, {
      chainDepth: hit.chainDepth,
      chargesEnergy: hit.source !== 'purge',
    });
    events.emit('brick:destroyed', { brick, hit, points });
    this.#runHook('onDestroyed', brick, hit);
  }

  #runHook(hook, brick, hit) {
    for (const { behavior, state, params } of brick.abilities) {
      behavior[hook]?.(brick, hit, { state, params, world: this.#world });
    }
  }
}
