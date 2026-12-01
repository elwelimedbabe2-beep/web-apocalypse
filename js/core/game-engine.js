/**
 * The simulation. It owns a game session and advances it by delta time. It has
 * no DOM access: presentation listens to events and reads public state, which
 * also lets the whole game run headless in tests.
 *
 * Time only advances in READY and PLAYING, so pausing freezes every ball,
 * brick and timer at once.
 */
import { updateInfection } from '../bricks/brick-behaviors.js';
import { BrickBoard } from '../bricks/brick-board.js';
import { Ball } from '../entities/ball.js';
import { Paddle } from '../entities/paddle.js';
import { reflect, separate } from '../systems/collision-system.js';
import { DamageSystem } from '../systems/damage-system.js';
import { moveBall } from '../systems/physics-system.js';
import { PowerUpSystem } from '../systems/power-up-system.js';
import { ScoringSystem } from '../systems/scoring-system.js';
import { clamp, randomRange } from '../utils/math-utils.js';
import {
  BALL, DIFFICULTY, PADDLE, POWERUPS, PURGE, SHIELD_Y, TIMING, WORLD,
} from './game-config.js';
import { GameState } from './game-state.js';

export class GameEngine {
  #states;
  #events;
  #preferences;
  #levels;
  #bestScore;
  #random;

  constructor({ states, events, preferences, levels, bestScore, random = Math.random }) {
    this.#states = states;
    this.#events = events;
    this.#preferences = preferences;
    this.#levels = levels;
    this.#bestScore = bestScore;
    this.#random = random;
    this.scoring = new ScoringSystem({ events, difficultyFactor: () => this.difficulty.score });
    this.powerUps = new PowerUpSystem({ events, random, dropFactor: () => this.difficulty.drops });
    this.#clearSession();
  }

  get difficulty() {
    return DIFFICULTY[this.#preferences.get('difficulty')];
  }

  get level() {
    return this.#levels.get(this.levelIndex);
  }

  get levelNumber() {
    return this.levelIndex + 1;
  }

  get levelCount() {
    return this.#levels.count;
  }

  get ballSpeed() {
    return this.level.speed * this.difficulty.speed * this.#preferences.get('ballSpeed')
      * this.rallyBoost * this.powerUps.speedFactor;
  }

  /* ---------------- Session lifecycle ---------------- */

  /** Starts a fresh run. The caller moves the state machine to READY. */
  startGame(levelIndex = 0) {
    this.#clearSession();
    this.active = true;
    this.lives = this.difficulty.lives;
    this.bestAtStart = this.#bestScore.get();
    this.#loadLevel(levelIndex);
    this.#events.emit('game:started');
  }

  /** Replays the current level with the score and lives it started with. */
  restartLevel() {
    if (!this.active || !this.#states.can(GameState.READY)) return false;
    this.scoring.restore(this.levelStart.scoring);
    this.lives = this.levelStart.lives;
    this.#loadLevel(this.levelIndex);
    return this.#states.transition(GameState.READY);
  }

  nextLevel() {
    if (!this.#states.is(GameState.LEVEL_COMPLETED) || this.levelNumber >= this.levelCount) return false;
    this.#loadLevel(this.levelIndex + 1);
    return this.#states.transition(GameState.READY);
  }

  /** Records the score and releases everything belonging to the run. */
  endSession() {
    if (this.active) this.saveBestScore();
    this.#clearSession();
    this.#events.emit('session:ended');
  }

  saveBestScore() {
    this.#bestScore.submit(this.scoring.score);
  }

  #clearSession() {
    this.active = false;
    this.levelIndex = 0;
    this.lives = 0;
    this.board = new BrickBoard();
    this.balls = [];
    this.paddle = new Paddle();
    this.damage?.clear();
    this.damage = null;
    this.world = null;
    this.powerUps.reset();
    this.scoring.reset();
    this.outcome = null;
    this.lastResult = null;
    this.levelsCompleted = 0;
    this.bestAtStart = 0;
    this.livesLostInLevel = 0;
    this.rallyBoost = 1;
    /** Animation clock: frozen whenever the simulation is. */
    this.clock = 0;
    this.time = 0;
  }

  #loadLevel(index) {
    this.levelIndex = index;
    this.board = this.#levels.build(index);
    this.world = this.#createWorld(this.board);
    this.damage = new DamageSystem(this.world);
    this.world.damage = this.damage;

    this.powerUps.reset();
    this.paddle = new Paddle();
    this.paddle.targetWidth = this.#paddleWidth();
    this.paddle.width = this.paddle.targetWidth;
    this.rallyBoost = 1;
    this.outcome = null;
    this.lastResult = null;
    this.livesLostInLevel = 0;
    this.time = 0;
    this.#serveBall();
    this.levelStart = { scoring: this.scoring.snapshot(), lives: this.lives };
    this.#events.emit('level:loaded', { index });
  }

  /** The shared context handed to brick abilities. */
  #createWorld(board) {
    const engine = this;
    const levels = this.#levels;
    return {
      board,
      damage: null,
      events: this.#events,
      scoring: this.scoring,
      random: this.#random,
      get balls() { return engine.balls; },
      get paddle() { return engine.paddle; },
      get difficulty() { return engine.difficulty; },
      /** Viruses created by infection so far in this level. */
      virusBirths: 0,
      /** Replaces a brick with a new one of another type in the same cell. */
      transform(brick, type) {
        board.remove(brick);
        brick.alive = false;
        const replacement = levels.createBrick(type, brick.column, brick.row);
        replacement.appear = 0.25;
        board.add(replacement);
        return replacement;
      },
    };
  }

  #paddleWidth() {
    return PADDLE.width * this.difficulty.paddle * this.powerUps.paddleFactor;
  }

  #serveBall() {
    const ball = new Ball({ x: this.paddle.x, y: this.paddle.y - BALL.radius, radius: BALL.radius });
    ball.attached = true;
    this.balls = [ball];
  }

  /* ---------------- Player commands ---------------- */

  launch() {
    if (!this.active || !this.#states.transition(GameState.PLAYING)) return false;
    for (const ball of this.balls) {
      if (!ball.attached) continue;
      const angle = randomRange(this.#random, -BALL.launchSpread, BALL.launchSpread)
        + this.paddle.velocity * PADDLE.spin;
      ball.launch(clamp(angle, -PADDLE.maxBounceAngle, PADDLE.maxBounceAngle));
      ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
    }
    this.#events.emit('ball:launch');
    return true;
  }

  /** Spends a full energy bar to damage every brick, sweeping upwards. */
  purge() {
    if (!this.active || this.outcome || !this.#states.is(GameState.PLAYING)) return false;
    if (!this.scoring.spendEnergy()) return false;
    const lowestRow = Math.max(0, ...this.board.bricks.map((brick) => brick.row));
    for (const brick of this.board.bricks) {
      const delay = (lowestRow - brick.row + 1) * PURGE.rowDelay;
      this.damage.schedule(brick, { source: 'purge', amount: PURGE.damage }, delay);
    }
    this.#events.emit('purge');
    return true;
  }

  /* ---------------- Simulation ---------------- */

  /**
   * @param {number} dt seconds since the previous frame
   * @param {{axis: number, targetX: number|null}} input
   */
  update(dt, input) {
    if (!this.active || dt <= 0 || !this.#states.is(GameState.READY, GameState.PLAYING)) return;
    this.clock += dt;
    this.#updatePaddle(dt, input);
    this.#updateBrickTimers(dt);

    if (this.#states.is(GameState.READY)) {
      this.#carryAttachedBalls();
      return;
    }

    this.time += dt;
    if (this.outcome) {
      this.#updateOutcome(dt);
      return;
    }

    this.#updateBrickAbilities(dt);
    this.damage.update(dt);
    this.powerUps.update(dt, this);
    this.#moveBalls(dt);
    this.scoring.update(dt);

    if (this.board.remainingRequired === 0) {
      this.outcome = { type: 'clear', timer: TIMING.levelClearDelay };
      this.powerUps.reset();
      this.#events.emit('level:cleared');
    } else if (this.balls.length === 0) {
      this.#loseLife();
    }
  }

  #updatePaddle(dt, input) {
    this.paddle.targetWidth = this.#paddleWidth();
    this.paddle.update(dt, input, this.#preferences.get('paddleSensitivity'));
  }

  #updateBrickTimers(dt) {
    for (const brick of this.board.bricks) {
      if (brick.flash > 0) brick.flash = Math.max(0, brick.flash - dt);
      if (brick.appear > 0) brick.appear = Math.max(0, brick.appear - dt);
    }
  }

  #updateBrickAbilities(dt) {
    // Copy: abilities may add or remove bricks while we iterate.
    for (const brick of [...this.board.bricks]) {
      for (const { behavior, state, params } of brick.abilities) {
        if (brick.alive) behavior.update?.(brick, dt, { state, params, world: this.world });
      }
      if (brick.alive) updateInfection(brick, dt, this.world);
    }
  }

  #carryAttachedBalls() {
    for (const ball of this.balls) {
      if (!ball.attached) continue;
      ball.x = clamp(this.paddle.x + ball.offset, ball.radius, WORLD.width - ball.radius);
      ball.y = this.paddle.y - ball.radius;
    }
  }

  #moveBalls(dt) {
    const speed = this.ballSpeed;
    const radius = this.powerUps.isActive('mega') ? BALL.megaRadius : BALL.radius;
    const physics = {
      paddle: this.paddle,
      bricks: () => this.board.bricks,
      onBrick: (ball, found) => this.#hitBrick(ball, found),
      onPaddle: (ball) => this.#hitPaddle(ball),
      onWall: (ball) => this.#hitWall(ball),
      onFloor: (ball) => this.#saveAtFloor(ball),
    };
    for (const ball of this.balls) {
      ball.radius = radius;
      ball.timeSinceBrick += dt;
      moveBall(ball, speed, dt, physics);
    }
    if (this.balls.some((ball) => ball.lost)) {
      this.balls = this.balls.filter((ball) => !ball.lost);
    }
  }

  #hitBrick(ball, { brick, contact }) {
    if (this.powerUps.isActive('mega')) {
      ball.timeSinceBrick = 0;
      const result = this.damage.damage(brick, { source: 'mega', amount: POWERUPS.mega.damage });
      // Only a shield stops a mega ball; otherwise it ploughs straight through.
      if (result !== 'blocked') {
        ball.piercing.add(brick);
        return;
      }
    }
    separate(ball, contact);
    // A brick that moved into a departing ball pushes it without taking damage.
    if (!reflect(ball, contact.normalX, contact.normalY)) return;
    ball.timeSinceBrick = 0;
    ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
    if (!this.powerUps.isActive('mega')) this.damage.damage(brick, { source: 'ball', amount: 1 });
  }

  #hitPaddle(ball) {
    this.rallyBoost = Math.min(BALL.maxBoost, this.rallyBoost + BALL.boostPerHit);
    this.#events.emit('ball:paddle', { x: ball.x, y: ball.y });
  }

  #hitWall(ball) {
    if (ball.timeSinceBrick > BALL.stallSeconds) {
      ball.rotate((this.#random() < 0.5 ? -1 : 1) * BALL.stallNudge);
      ball.enforceMinimumAngles(BALL.minVertical, BALL.minHorizontal);
      ball.timeSinceBrick = 0;
    }
    this.#events.emit('ball:wall', { x: ball.x, y: ball.y });
  }

  /** @returns {boolean} true when something stops the ball from being lost */
  #saveAtFloor(ball) {
    // Once the level is won the ball can no longer be lost.
    const won = this.outcome?.type === 'clear';
    const floor = won ? WORLD.height : SHIELD_Y;
    if (ball.y + ball.radius < floor || !(won || this.powerUps.consumeShield(ball))) return false;
    ball.y = floor - ball.radius;
    ball.dirY = -Math.abs(ball.dirY);
    return true;
  }

  #loseLife() {
    this.lives -= 1;
    this.livesLostInLevel += 1;
    this.rallyBoost = 1;
    this.scoring.breakCombo();
    this.damage.clear();
    this.powerUps.reset();
    this.#events.emit('life:lost', { lives: this.lives });

    if (this.lives <= 0) {
      this.outcome = { type: 'over', timer: TIMING.gameOverDelay };
      this.saveBestScore();
      return;
    }
    this.#serveBall();
    this.#states.transition(GameState.READY);
    this.#carryAttachedBalls();
  }

  /** Lets the final effects play before showing the summary. */
  #updateOutcome(dt) {
    this.outcome.timer -= dt;
    this.damage.update(dt);
    if (this.outcome.type === 'clear') this.#moveBalls(dt);
    if (this.outcome.timer > 0) return;
    if (this.outcome.type === 'clear') this.#completeLevel();
    else this.#endGame();
  }

  #completeLevel() {
    const brickScore = this.scoring.score - this.levelStart.scoring.score;
    const perfect = this.livesLostInLevel === 0;
    const bonus = this.scoring.awardLevel({ levelNumber: this.levelNumber, lives: this.lives, perfect });
    this.levelsCompleted = this.levelNumber;
    this.lastResult = {
      levelNumber: this.levelNumber,
      brickScore,
      bonus,
      perfect,
      score: this.scoring.score,
      isFinal: this.levelNumber === this.levelCount,
    };
    this.damage.clear();
    this.saveBestScore();
    this.#states.transition(GameState.LEVEL_COMPLETED);
    this.#events.emit('level:completed', this.lastResult);
  }

  #endGame() {
    this.saveBestScore();
    this.lastResult = {
      score: this.scoring.score,
      best: this.#bestScore.get(),
      isNewBest: this.scoring.score > this.bestAtStart,
      maxCombo: this.scoring.maxCombo,
      levelsCompleted: this.levelsCompleted,
    };
    this.#states.transition(GameState.GAME_OVER);
    this.#events.emit('game:over', this.lastResult);
  }
}
