import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';

const chips = () => [...document.querySelectorAll('.powerup')].map((chip) => ({
  id: chip.dataset.powerup,
  name: chip.querySelector('.powerup__name').textContent,
  time: chip.querySelector('.powerup__time').textContent,
  bar: chip.querySelector('.powerup__bar').style.transform,
}));
const canvasBox = () => {
  const box = document.getElementById('game-canvas').getBoundingClientRect();
  return [box.x, box.y, box.width, box.height].map(Math.round);
};

describe('power-ups and scoring in the browser', () => {
  let server;
  let browser;
  let page;

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.setViewport(390, 844, { mobile: true });
    await page.setLanguages(['ar']);
    await page.emulateMedia({ 'prefers-color-scheme': 'dark', pointer: 'coarse' });
    await page.goto(`${server.url}?debug`);
  });
  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it('illustrates every power-up in the guide', async () => {
    await page.click('[data-action="how-to-play"]');
    const names = await page.evaluate(() => [...document.querySelectorAll('[data-powerup-codex] h3')].map((node) => node.textContent));
    assert.equal(names.length, 7);
    assert.ok(names.every((name) => /[؀-ۿ]/.test(name)));
    await page.evaluate(() => document.querySelector('[data-powerup-codex]').scrollIntoView());
    await page.screenshot(`${SHOTS}/codex-powerups-ar.png`);
    await page.click('[data-screen="howto"] [data-action="back"]');
  });

  it('shows timed power-ups without resizing the playfield', async () => {
    await page.click('[data-action="start"]');
    await page.settle();
    const before = await page.evaluate(canvasBox);
    await page.evaluate(() => {
      const { engine } = window.__apocalypse;
      engine.launch();
      window.__keeper = setInterval(() => {
        for (const ball of engine.balls) if (ball.y > 760) ball.dirY = -Math.abs(ball.dirY);
      }, 20);
      for (const type of ['multiball', 'wide', 'laser', 'shield']) engine.powerUps.activate(type, engine);
      engine.powerUps.spawn('mega', 200, 480);
      engine.powerUps.spawn('malware', 520, 520);
    });
    await sleep(900);
    const active = await page.evaluate(chips);
    assert.deepEqual(active.map((chip) => chip.id).sort(), ['laser', 'shield', 'wide']);
    for (const chip of active) assert.match(chip.name, /[؀-ۿ]/);
    assert.deepEqual(await page.evaluate(canvasBox), before);
    await page.screenshot(`${SHOTS}/powerups-phone-ar.png`);
    assert.ok(await page.evaluate(() => window.__apocalypse.engine.balls.length >= 2));
  });

  it('freezes timers while paused', async () => {
    await page.evaluate(() => window.__apocalypse.game.pause());
    const frozen = await page.evaluate(chips);
    await sleep(1300);
    assert.deepEqual(await page.evaluate(chips), frozen);
    await page.click('[data-action="resume"]');
    await sleep(1200);
    assert.notDeepEqual(await page.evaluate(chips), frozen);
  });

  it('changes language during a game, including active chips', async () => {
    await page.evaluate(() => {
      const { game, preferences } = window.__apocalypse;
      game.pause();
      preferences.set('language', 'fr');
      game.resume();
    });
    await sleep(150);
    const active = await page.evaluate(chips);
    assert.ok(active.some((chip) => chip.name === 'Raquette large'));
    assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
  });

  it('restarts cleanly with several balls in play', async () => {
    await page.click('.hud-actions [data-action="restart"]');
    await page.click('[data-confirm="accept"]');
    await sleep(200);
    assert.deepEqual(await page.evaluate(() => {
      const { engine } = window.__apocalypse;
      return [engine.balls.length, engine.powerUps.active.length, engine.powerUps.capsules.length, document.querySelectorAll('.powerup').length];
    }), [1, 0, 0, 0]);
  });

  it('enables the purge button when charged and fires it by touch and key', async () => {
    const disabled = () => document.querySelector('[data-action="purge"]').disabled;
    assert.equal(await page.evaluate(disabled), true);
    await page.evaluate(() => { const { engine } = window.__apocalypse; engine.launch(); engine.scoring.energy = 100; });
    await page.waitFor(() => !document.querySelector('[data-action="purge"]').disabled);
    await page.screenshot(`${SHOTS}/purge-ready.png`);
    const count = await page.evaluate(() => window.__apocalypse.engine.board.bricks.length);
    await page.click('[data-action="purge"]');
    await page.waitFor((previous) => window.__apocalypse.engine.board.bricks.length < previous, { args: [count] });
    assert.equal(await page.evaluate(disabled), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'game-canvas');
    await page.evaluate(() => { window.__apocalypse.engine.scoring.energy = 100; });
    await page.press('e');
    assert.equal(await page.evaluate(() => window.__apocalypse.engine.scoring.energy), 0);
    await page.evaluate(() => clearInterval(window.__keeper));
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.warnings, []);
  });
});
