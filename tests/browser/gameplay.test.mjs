import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';

const game = () => {
  const { engine, states } = window.__apocalypse;
  return {
    state: states.current,
    paddle: engine.paddle.x,
    width: engine.paddle.width,
    balls: engine.balls.map((ball) => ({ x: ball.x, y: ball.y, attached: ball.attached })),
    score: engine.scoring.score,
    lives: engine.lives,
    bricks: engine.board.bricks.length,
    clock: engine.clock,
    active: engine.active,
  };
};
const openDialog = () => [...document.querySelectorAll('dialog[open]')]
  .map((dialog) => dialog.dataset.dialog).sort().join(',') || null;
/** Screen coordinates of a point given in world units. */
const toScreen = (x, y) => {
  const box = document.getElementById('game-canvas').getBoundingClientRect();
  return { x: box.left + (x / 720) * box.width, y: box.top + (y / 960) * box.height };
};

describe('game engine in the browser', () => {
  let server;
  let browser;
  const pages = [];

  async function openGame({ width = 1366, height = 768, mobile = false, languages = ['en'] } = {}) {
    const page = await browser.newPage();
    pages.push(page);
    await page.setViewport(width, height, { mobile });
    await page.emulateMedia({ 'prefers-color-scheme': 'dark', pointer: mobile ? 'coarse' : 'fine' });
    await page.setLanguages(languages);
    await page.goto(`${server.url}?debug`);
    await page.click('[data-action="start"]');
    await page.waitFor(() => window.__apocalypse.states.current === 'READY');
    await page.settle();
    return page;
  }

  const waitState = (page, state) => page.waitFor((value) => window.__apocalypse.states.current === value, { args: [state] });
  const moveTo = async (page, worldX) => {
    const point = await page.evaluate(toScreen, worldX, 700);
    await page.mouseMove(point.x, point.y);
  };

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
  });
  afterEach(async () => {
    for (const page of pages) assert.deepEqual(page.errors, []);
    await Promise.all(pages.splice(0).map((page) => page.close()));
  });
  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it('shows the playfield, banner and HUD', async () => {
    const page = await openGame();
    const view = await page.evaluate(() => {
      const canvas = document.getElementById('game-canvas').getBoundingClientRect();
      return {
        ratio: canvas.width / canvas.height,
        fits: canvas.bottom <= innerHeight && canvas.right <= innerWidth && canvas.height > innerHeight * 0.85,
        banner: document.querySelector('[data-banner]').dataset.visible,
        level: document.querySelector('[data-hud="level"]').textContent,
        lives: document.querySelector('[data-hud="lives"]').textContent,
        focused: document.activeElement.id,
        backdrop: getComputedStyle(document.querySelector('.backdrop')).visibility,
      };
    });
    assert.ok(Math.abs(view.ratio - 0.75) < 0.01, `ratio ${view.ratio}`);
    assert.deepEqual([view.fits, view.banner, view.level.split('/')[0], view.lives, view.focused, view.backdrop],
      [true, 'true', '1', '3', 'game-canvas', 'hidden']);
    await page.screenshot(`${SHOTS}/game-ready-desktop.png`);
  });

  it('follows the mouse, clamps at the edges and launches on click', async () => {
    const page = await openGame();
    await moveTo(page, 150);
    await page.waitFor(() => Math.abs(window.__apocalypse.engine.paddle.x - 150) < 3);
    const left = await page.evaluate(toScreen, 0, 700);
    await page.mouseMove(left.x - 120, left.y);
    await page.waitFor(() => Math.abs(window.__apocalypse.engine.paddle.x - window.__apocalypse.engine.paddle.width / 2) < 0.5);
    let state = await page.evaluate(game);
    assert.ok(Math.abs(state.balls[0].x - state.paddle) < 0.01, 'ball rides the paddle');

    const point = await page.evaluate(toScreen, 360, 600);
    await page.clickAt(point.x, point.y);
    await waitState(page, 'PLAYING');
    await sleep(250);
    state = await page.evaluate(game);
    assert.equal(state.balls[0].attached, false);
    assert.ok(state.balls[0].y < 860);
    assert.equal(await page.evaluate(() => document.querySelector('[data-banner]').dataset.visible), 'false');
    await page.screenshot(`${SHOTS}/game-playing-desktop.png`);
  });

  it('moves with the arrows and A/D and launches with Space', async () => {
    const page = await openGame();
    for (const [key, sign] of [['ArrowLeft', -1], ['ArrowRight', 1], ['a', -1], ['d', 1]]) {
      const before = (await page.evaluate(game)).paddle;
      await page.keyDown(key);
      await sleep(180);
      await page.keyUp(key);
      await sleep(250);
      const after = (await page.evaluate(game)).paddle;
      assert.ok((after - before) * sign > 40, `${key} moved ${after - before}`);
    }
    await page.keyDown('ArrowRight');
    await sleep(1300);
    await page.keyUp('ArrowRight');
    const state = await page.evaluate(game);
    assert.ok(Math.abs(state.paddle - (720 - state.width / 2)) < 0.5, 'stops at the wall');
    await page.press(' ');
    await waitState(page, 'PLAYING');
  });

  it('pauses with Escape, freezes the game and resumes the same state', async () => {
    const page = await openGame();
    await page.press(' ');
    await sleep(300);
    await page.press('Escape');
    await waitState(page, 'PAUSED');
    assert.equal(await page.evaluate(openDialog), 'pause');
    const frozen = await page.evaluate(game);
    const pixels = await page.evaluate(() => document.getElementById('game-canvas').toDataURL());
    await page.keyDown('ArrowLeft');
    await moveTo(page, 40);
    await sleep(600);
    await page.keyUp('ArrowLeft');
    assert.deepEqual(await page.evaluate(game), frozen);
    assert.equal(await page.evaluate(() => document.getElementById('game-canvas').toDataURL()), pixels);
    await page.screenshot(`${SHOTS}/game-pause-desktop.png`);
    await page.press('Escape');
    await waitState(page, 'PLAYING');
    assert.equal(await page.evaluate(openDialog), null);
    await page.press('Escape');
    await waitState(page, 'PAUSED');
    await page.press('Escape');
    await waitState(page, 'PLAYING');
    await page.press('p');
    await waitState(page, 'PAUSED');
    await page.click('[data-action="resume"]');
    await waitState(page, 'PLAYING');
  });

  it('opens settings from the pause menu without losing the game', async () => {
    const page = await openGame();
    await page.press(' ');
    await sleep(300);
    await page.click('[data-action="pause"]');
    const frozen = await page.evaluate(game);
    await page.click('dialog[data-dialog="pause"] [data-action="settings"]');
    await waitState(page, 'SETTINGS');
    assert.equal(await page.evaluate(openDialog), null);
    await page.click('input[name="settings-language"][value="ar"]');
    await page.click('input[name="settings-theme"][value="light"]');
    await page.click('[data-screen="settings"] [data-action="back"]');
    await waitState(page, 'PAUSED');
    assert.equal(await page.evaluate(openDialog), 'pause');
    assert.deepEqual(await page.evaluate(game), frozen);
    assert.equal(await page.evaluate(() => document.querySelector('[data-action="resume"]').textContent), 'استئناف اللعب');
    await page.screenshot(`${SHOTS}/game-pause-ar-light.png`);
    await page.press('Escape');
    await waitState(page, 'PLAYING');
    await sleep(200);
    assert.equal(await page.evaluate(() => document.querySelector('.hud dt').textContent), 'النقاط');
  });

  it('asks before restarting or leaving, and cancelling keeps the game', async () => {
    const page = await openGame();
    await page.press(' ');
    await sleep(200);
    for (const action of ['restart', 'exit']) {
      await page.click(`.hud-actions [data-action="${action}"]`);
      await waitState(page, 'PAUSED');
      assert.equal(await page.evaluate(openDialog), 'confirm');
      await page.click('[data-confirm="cancel"]');
      await waitState(page, 'PLAYING');
      assert.equal(await page.evaluate(openDialog), null);
    }
    // Escape answers "no" to the question.
    await page.click('.hud-actions [data-action="exit"]');
    await page.press('Escape');
    await waitState(page, 'PLAYING');
    // Cancelling a question asked from the pause menu returns to that menu.
    await page.press('Escape');
    await page.click('dialog[data-dialog="pause"] [data-action="restart"]');
    assert.equal(await page.evaluate(openDialog), 'confirm,pause');
    await page.click('[data-confirm="cancel"]');
    assert.equal(await page.evaluate(openDialog), 'pause');
    assert.equal((await page.evaluate(game)).state, 'PAUSED');
  });

  it('restarts several times, then exits to a clean main menu', async () => {
    const page = await openGame();
    for (let round = 0; round < 4; round += 1) {
      await page.press(' ');
      await waitState(page, 'PLAYING');
      await page.evaluate(() => { window.__apocalypse.engine.scoring.score = 500; window.__apocalypse.engine.lives = 1; });
      await page.click('.hud-actions [data-action="restart"]');
      await page.click('[data-confirm="accept"]');
      await waitState(page, 'READY');
      const state = await page.evaluate(game);
      assert.deepEqual([state.score, state.lives, state.balls.length, state.balls[0].attached], [0, 3, 1, true]);
    }
    await page.evaluate(() => { window.__apocalypse.engine.scoring.score = 4321; });
    await page.click('.hud-actions [data-action="exit"]');
    await page.click('[data-confirm="accept"]');
    await waitState(page, 'MENU');
    assert.equal((await page.evaluate(game)).active, false);
    assert.equal(await page.evaluate(() => document.querySelector('[data-best-score]').textContent), '4,321');
    await page.reload();
    assert.equal(await page.evaluate(() => document.querySelector('[data-best-score]').textContent), '4,321');
    await page.click('[data-action="start"]');
    await waitState(page, 'READY');
    assert.equal((await page.evaluate(game)).score, 0);
  });

  it('counts lives down to a working game over screen', async () => {
    const page = await openGame();
    for (let life = 3; life > 0; life -= 1) {
      await page.waitFor(() => window.__apocalypse.states.current === 'READY');
      await page.press(' ');
      await page.evaluate(() => {
        const { engine } = window.__apocalypse;
        engine.paddle.x = 640;
        Object.assign(engine.balls[0], { x: 40, y: 930, dirX: 0, dirY: 1 });
      });
      await page.waitFor((remaining) => window.__apocalypse.engine.lives === remaining, { args: [life - 1] });
    }
    await waitState(page, 'GAME_OVER');
    assert.equal(await page.evaluate(openDialog), 'gameover');
    await page.press('Escape');
    await sleep(200);
    assert.equal(await page.evaluate(openDialog), 'gameover', 'Escape cannot dismiss the summary');
    await page.screenshot(`${SHOTS}/game-over.png`);
    await page.click('dialog[data-dialog="gameover"] [data-action="play-again"]');
    await waitState(page, 'READY');
    assert.equal((await page.evaluate(game)).lives, 3);
  });

  it('pauses when the tab is hidden', async () => {
    const page = await openGame();
    await page.press(' ');
    await waitState(page, 'PLAYING');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitState(page, 'PAUSED');
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(150);
    assert.equal((await page.evaluate(game)).state, 'PAUSED', 'returning does not resume by itself');
  });

  it('steers by dragging and launches by tapping on a phone without scrolling', async () => {
    const page = await openGame({ width: 390, height: 844, mobile: true });
    const start = await page.evaluate(toScreen, 360, 900);
    const y = Math.min(start.y + 80, 830);
    await page.touch('touchStart', start.x, y);
    for (let step = 1; step <= 8; step += 1) await page.touch('touchMove', start.x - step * 15, y - step * 8);
    await sleep(350);
    const expected = 360 - (120 / (await page.evaluate(() => document.getElementById('game-canvas').getBoundingClientRect().width))) * 720;
    assert.ok(Math.abs((await page.evaluate(game)).paddle - expected) < 6);
    await page.touch('touchEnd');
    assert.equal((await page.evaluate(game)).state, 'READY', 'a drag does not launch');
    assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelector('[data-screen="game"]').scrollTop]), [0, 0]);
    await page.screenshot(`${SHOTS}/game-ready-phone.png`);
    await page.touch('touchStart', 200, y);
    await page.touch('touchEnd');
    await waitState(page, 'PLAYING');
  });

  it('keeps world coordinates and layout through resizes and rotation', async () => {
    const page = await openGame();
    await page.press(' ');
    await sleep(200);
    await page.press('Escape');
    const frozen = await page.evaluate(game);
    for (const [width, height, mobile] of [[320, 568, true], [360, 640, true], [390, 844, true], [430, 932, true], [844, 390, true], [768, 1024, true], [1000, 900, false], [1024, 768, false], [600, 480, false], [1920, 1080, false], [2560, 1440, false]]) {
      await page.setViewport(width, height, { mobile });
      await sleep(120);
      assert.deepEqual(await page.evaluate(game), frozen, `${width}x${height} changed the world`);
      const layout = await page.evaluate(() => {
        const inside = (element) => {
          const box = element.getBoundingClientRect();
          return box.left >= -0.5 && box.top >= -0.5 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5;
        };
        const canvas = document.getElementById('game-canvas').getBoundingClientRect();
        const others = [...document.querySelectorAll('.hud, .hud-actions, .energy')].map((node) => node.getBoundingClientRect());
        const overlap = others.some((box) => box.left < canvas.right - 1 && box.right > canvas.left + 1 && box.top < canvas.bottom - 1 && box.bottom > canvas.top + 1);
        return {
          ratio: Math.round((canvas.width / canvas.height) * 100) / 100,
          outside: [...document.querySelectorAll('#game-canvas, .stat, .hud-actions button, .energy')].filter((node) => !inside(node)).length,
          overlap,
          usesSpace: canvas.width >= Math.min(innerWidth - (innerWidth > innerHeight ? 340 : 0), innerHeight * 0.75) * 0.8,
          scrolls: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert.deepEqual(layout, { ratio: 0.75, outside: 0, overlap: false, usesSpace: true, scrolls: false }, `${width}x${height}`);
    }
  });
});
