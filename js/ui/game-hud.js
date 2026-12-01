/**
 * The heads-up display. update() runs every frame, so it touches the DOM only
 * when a displayed value actually changes.
 */
import { POWERUPS, SCORING } from '../core/game-config.js';
import { paintPowerIcon } from '../rendering/power-icons.js';
import { previewCanvas } from './codex-controller.js';

const ICON = 20;

export class GameHud {
  #i18n;
  #elements;
  #shown = new Map();
  /** Active power-up chips by id. */
  #chips = new Map();

  constructor(root, i18n) {
    this.#i18n = i18n;
    const find = (name) => root.querySelector(`[data-hud="${name}"]`);
    this.#elements = {
      score: find('score'),
      level: find('level'),
      lives: find('lives'),
      combo: find('combo'),
      comboBox: find('combo-box'),
      energy: find('energy'),
      energyFill: find('energy-fill'),
      purge: find('purge'),
      powerups: find('powerups'),
    };
  }

  /** Forces every value to be written again (new game, language change). */
  refresh() {
    this.#shown.clear();
    this.#chips.clear();
    this.#elements.powerups.replaceChildren();
  }

  #changed(name, value) {
    if (this.#shown.get(name) === value) return false;
    this.#shown.set(name, value);
    return true;
  }

  update(engine) {
    if (!engine.active) return;
    const { scoring } = engine;
    const elements = this.#elements;

    if (this.#changed('score', scoring.score)) {
      elements.score.textContent = this.#i18n.formatNumber(scoring.score);
    }
    if (this.#changed('level', engine.levelNumber)) {
      elements.level.textContent = `${engine.levelNumber}/${engine.levelCount}`;
    }
    if (this.#changed('lives', engine.lives)) {
      elements.lives.textContent = this.#i18n.formatNumber(Math.max(0, engine.lives));
      elements.lives.dataset.low = String(engine.lives <= 1);
    }
    if (this.#changed('combo', scoring.combo)) {
      const multiplier = scoring.multiplier;
      elements.combo.textContent = multiplier > 1
        ? `${scoring.combo} ×${this.#i18n.formatNumber(multiplier)}`
        : String(scoring.combo);
      elements.comboBox.dataset.active = String(scoring.combo >= 2);
    }
    const energy = Math.floor((scoring.energy / SCORING.energyMax) * 100);
    if (this.#changed('energy', energy)) {
      elements.energy.setAttribute('aria-valuenow', String(energy));
      elements.energyFill.style.transform = `scaleX(${energy / 100})`;
      elements.energy.dataset.full = String(scoring.isEnergyFull);
      elements.purge.disabled = !scoring.isEnergyFull;
    }
    this.#updatePowerUps(engine.powerUps.active);
  }

  #updatePowerUps(active) {
    for (const [id, chip] of this.#chips) {
      if (active.some((entry) => entry.id === id)) continue;
      chip.element.remove();
      this.#chips.delete(id);
    }
    for (const { id, remaining, duration } of active) {
      const chip = this.#chips.get(id) ?? this.#addChip(id);
      const seconds = Math.ceil(remaining);
      if (seconds !== chip.seconds) {
        chip.seconds = seconds;
        chip.time.textContent = this.#i18n.t('hud.seconds', { seconds });
      }
      chip.bar.style.transform = `scaleX(${Math.max(0, remaining / duration).toFixed(3)})`;
    }
  }

  #addChip(id) {
    const element = document.createElement('li');
    element.className = 'powerup';
    element.dataset.powerup = id;
    element.style.setProperty('--power', POWERUPS[id].color);
    const icon = previewCanvas(ICON, ICON, (ctx) => paintPowerIcon(ctx, id, ICON / 2, ICON / 2, ICON, POWERUPS[id].color));
    const name = document.createElement('span');
    name.className = 'powerup__name';
    name.textContent = this.#i18n.t(`powerups.${id}.name`);
    const time = document.createElement('span');
    time.className = 'powerup__time';
    const bar = document.createElement('span');
    bar.className = 'powerup__bar';
    element.append(icon, name, time, bar);
    this.#elements.powerups.append(element);
    const chip = { element, time, bar, seconds: null };
    this.#chips.set(id, chip);
    return chip;
  }
}
