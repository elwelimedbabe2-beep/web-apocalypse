/** End-to-end journeys, the responsive matrix and accessibility checks. */
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';
const NO_STORAGE = `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });`;

const SIZES = [
  [320, 568, true], [360, 640, true], [390, 844, true], [430, 932, true], [568, 320, true], [844, 390, true],
  [768, 1024, true], [1024, 768, false], [1366, 768, false], [1920, 1080, false], [2560, 1440, false],
];

/** Plays the live game much faster than real time, through the real engine. */
const fastForward = (miss = false) => {
  const { engine, states, effects } = window.__apocalypse;
  let aim = 0;
  clearInterval(window.__fast);
  window.__fast = setInterval(() => {
    for (let step = 0; step < 40; step += 1) {
      if (states.is('READY')) engine.launch();
      if (!states.is('PLAYING')) return;
      if (!miss) {
        engine.lives = Math.max(engine.lives, 3);
        if (engine.scoring.isEnergyFull) engine.purge();
      }
      const ball = [...engine.balls].sort((a, b) => b.y * Math.sign(b.dirY) - a.y * Math.sign(a.dirY))[0];
      aim = (aim + 0.0007) % 1.4;
      const away = ball && ball.x < 360 ? 650 : 70;
      const target = ball ? (miss ? away : ball.x - (aim - 0.7) * (engine.paddle.width / 2)) : null;
      engine.update(1 / 60, { axis: 0, targetX: target });
      effects.update(1 / 60);
    }
  }, 16);
};

/** Problems with the layout of whatever is currently visible. */
const layoutProblems = () => {
  const problems = [];
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  const scope = dialog ?? [...document.querySelectorAll('[data-screen]')].find((screen) => !screen.hidden);
  const visible = (element) => element.getClientRects().length > 0 && !element.closest('.visually-hidden');
  const label = (element) => `${element.tagName.toLowerCase()}.${element.className} "${element.textContent.trim().slice(0, 30)}"`;

  if (document.documentElement.scrollWidth > innerWidth) problems.push('page scrolls sideways');
  if (scope.scrollWidth > scope.clientWidth + 1) problems.push('container scrolls sideways');
  for (const element of scope.querySelectorAll('button, .stat, .energy, #game-canvas, .powerup, .results > div, .dialog__title')) {
    if (!visible(element) || element.classList.contains('visually-hidden')) continue;
    const box = element.getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5 || box.top < -0.5 || box.bottom > innerHeight + 0.5) {
      // Scrolling pages may continue below the fold; dialogs and the game may not.
      if (dialog || scope.dataset.screen === 'game' || box.left < -0.5 || box.right > innerWidth + 0.5) problems.push(`outside: ${label(element)}`);
    }
  }
  // Measures the text itself, so decorative overflow (button sheen) is ignored.
  for (const element of scope.querySelectorAll('button, .stat dt, .stat dd, .results dt, .results dd, .segmented__option span')) {
    if (!visible(element) || !element.textContent.trim()) continue;
    const box = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      // Text hidden on purpose (kept for screen readers) occupies a 1px box.
      const hidden = node.parentElement.closest('.visually-hidden') || node.parentElement.getBoundingClientRect().width <= 1;
      if (!node.textContent.trim() || hidden) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      if (text.left < box.left - 1 || text.right > box.right + 1) problems.push(`clipped text: ${label(element)}`);
    }
  }
  if (!dialog && scope.dataset.screen === 'game') {
    const parts = ['.hud', '.energy', '.hud-actions', '.powerups', '.stage__frame']
      .map((selector) => ({ selector, box: scope.querySelector(selector).getBoundingClientRect() }));
    for (let i = 0; i < parts.length; i += 1) {
      for (let j = i + 1; j < parts.length; j += 1) {
        const a = parts[i].box;
        const b = parts[j].box;
        if (a.width && b.width && a.height && b.height && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
          problems.push(`overlap: ${parts[i].selector} and ${parts[j].selector}`);
        }
      }
    }
  }
  return problems;
};

describe('integration', () => {
  let server;
  let browser;
  const pages = [];

  async function openPage({ width = 1366, height = 768, mobile = false, language = 'en', theme = 'dark', init } = {}) {
    const page = await browser.newPage();
    pages.push(page);
    await page.setViewport(width, height, { mobile });
    await page.emulateMedia({ 'prefers-color-scheme': theme, pointer: mobile ? 'coarse' : 'fine' });
    await page.setLanguages([language]);
    if (init) await page.addInitScript(init);
    await page.goto(`${server.url}?debug`);
    return page;
  }
  const state = (page, value, timeout = 60000) => page.waitFor((expected) => window.__apocalypse.states.current === expected, { args: [value], timeout });

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
  });
  afterEach(async () => {
    for (const page of pages) {
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.warnings, []);
    }
    await Promise.all(pages.splice(0).map((page) => page.close()));
  });
  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it('plays the whole campaign in Arabic, light theme, on a phone without storage', async () => {
    const page = await openPage({ width: 390, height: 844, mobile: true, language: 'ar', theme: 'light', init: NO_STORAGE });
    await page.click('[data-action="start"]');
    await state(page, 'READY');
    await page.settle();
    await page.touch('touchStart', 195, 760);
    await page.touch('touchEnd');
    await state(page, 'PLAYING');
    for (let level = 1; level <= 6; level += 1) {
      await page.evaluate(fastForward);
      await state(page, 'LEVEL_COMPLETED');
      await page.settle();
      assert.deepEqual(await page.evaluate(layoutProblems), [], `summary of level ${level}`);
      await page.screenshot(`${SHOTS}/journey-ar-level-${level}.png`);
      if (level < 6) {
        await page.click('dialog[open] [data-action="next-level"]');
        await state(page, 'READY');
        assert.equal(await page.evaluate('window.__apocalypse.engine.levelNumber'), level + 1);
      }
    }
    const total = await page.evaluate('window.__apocalypse.engine.scoring.score');
    assert.equal(await page.evaluate('window.__apocalypse.engine.levelsCompleted'), 6);
    await page.evaluate('clearInterval(window.__fast)');
    await page.click('dialog[open] [data-action="menu"]');
    await state(page, 'MENU');
    assert.equal(await page.evaluate(() => Number(document.querySelector('[data-best-score]').textContent.replace(/\D/g, ''))), total);
  });

  it('loses a run in French, shows the summary and starts again', async () => {
    const page = await openPage({ language: 'fr' });
    await page.click('[data-action="start"]');
    await state(page, 'READY');
    await page.evaluate(fastForward);
    await state(page, 'LEVEL_COMPLETED');
    await page.click('dialog[open] [data-action="next-level"]');
    await page.evaluate(fastForward, true);
    await state(page, 'GAME_OVER');
    await page.evaluate('clearInterval(window.__fast)');
    await page.settle();
    const summary = await page.evaluate(() => Object.fromEntries(
      [...document.querySelectorAll('dialog[open] [data-result]')].map((node) => [node.dataset.result, node.textContent]),
    ));
    const score = await page.evaluate('window.__apocalypse.engine.scoring.score');
    assert.equal(summary.levels, '1/6');
    assert.equal(Number(summary.score.replace(/\D/g, '')), score);
    assert.equal(summary.best, summary.score);
    assert.ok(Number(summary.maxCombo) >= 1);
    assert.equal(await page.evaluate(() => document.querySelector('dialog[open] [data-new-best]').hidden), false);
    await page.screenshot(`${SHOTS}/journey-fr-gameover.png`);
    await page.click('dialog[open] [data-action="play-again"]');
    await state(page, 'READY');
    assert.deepEqual(await page.evaluate('(() => { const e = window.__apocalypse.engine; return [e.levelNumber, e.scoring.score, e.lives]; })()'), [1, 0, 3]);
    await page.click('.hud-actions [data-action="exit"]');
    await page.click('[data-confirm="accept"]');
    await state(page, 'MENU');
    await page.reload();
    assert.equal(await page.evaluate(() => Number(document.querySelector('[data-best-score]').textContent.replace(/\D/g, ''))), score);
  });

  for (const [index, language] of ['ar', 'fr', 'en'].entries()) {
    it(`${language}: every screen and dialog fits all ${SIZES.length} sizes`, async () => {
      const found = [];
      const page = await openPage({ language, theme: index % 2 ? 'dark' : 'light' });
      const sweep = async (name) => {
        for (const [width, height, mobile] of SIZES) {
          await page.setViewport(width, height, { mobile });
          await sleep(60);
          // Rotating a phone pauses on purpose; measure the running game.
          if (name === 'game') await page.evaluate('window.__apocalypse.game.resume()');
          await page.settle();
          for (const problem of await page.evaluate(layoutProblems)) found.push(`${name} ${width}x${height}: ${problem}`);
          if (['320x568', '568x320', '768x1024', '2560x1440'].includes(`${width}x${height}`)) {
            await page.screenshot(`${SHOTS}/matrix-${language}-${name}-${width}x${height}.png`);
          }
        }
        await page.setViewport(1366, 768);
      };

      await sweep('menu');
      for (const action of ['settings', 'how-to-play', 'about']) {
        await page.click(`[data-action="${action}"]`);
        await sweep(action);
        await page.click('[data-screen]:not([hidden]) [data-action="back"]');
      }
      await page.click('[data-action="start"]');
      await page.evaluate(() => {
        const { engine } = window.__apocalypse;
        engine.launch();
        for (const type of ['mega', 'wide', 'laser', 'slow', 'shield']) engine.powerUps.activate(type, engine);
        engine.scoring.score = 9999999;
        engine.scoring.combo = 188;
        engine.scoring.comboTime = 999;
        engine.scoring.energy = 100;
        // Hold the simulation still while the layout is measured.
        engine.update = () => {};
        window.__apocalypse.game.frame(0.016);
      });
      await sweep('game');
      await page.click('.hud-actions [data-action="pause"]');
      await sweep('pause');
      await page.click('dialog[open] [data-action="exit"]');
      await sweep('confirm');
      await page.click('[data-confirm="cancel"]');
      await page.click('[data-action="resume"]');
      for (const [kind, next] of [['complete', 'LEVEL_COMPLETED'], ['final', 'LEVEL_COMPLETED'], ['gameover', 'GAME_OVER']]) {
        await page.evaluate((target, isFinal) => {
          const { engine, states } = window.__apocalypse;
          if (!states.is('PLAYING')) { engine.startGame(); states.transition('MENU'); states.transition('READY'); states.transition('PLAYING'); }
          engine.lastResult = target === 'GAME_OVER'
            ? { score: 9999999, best: 9999999, isNewBest: true, maxCombo: 999, levelsCompleted: 5 }
            : { brickScore: 888888, bonus: { clear: 7500, lives: 3125, perfect: 3125 }, perfect: true, score: 9999999, isFinal };
          states.transition(target);
        }, next, kind === 'final');
        await sweep(kind);
        await page.evaluate(() => {
          const { states } = window.__apocalypse;
          states.transition('READY');
          states.transition('PLAYING');
        });
      }
      assert.deepEqual(found, []);
    });
  }

  it('can be driven with the keyboard alone, with visible focus', async () => {
    const page = await openPage();
    const focus = () => {
      const element = document.activeElement;
      const target = element.matches('.segmented__option input') ? element.nextElementSibling : element;
      return {
        what: element.dataset.action ?? element.dataset.confirm ?? element.dataset.setting ?? element.id,
        ring: element.id === 'game-canvas' || getComputedStyle(target).outlineStyle !== 'none',
      };
    };
    const tabTo = async (what) => {
      for (let i = 0; i < 40; i += 1) {
        await page.press('Tab');
        const current = await page.evaluate(focus);
        if (current.what === what) {
          assert.ok(current.ring, `no focus ring on ${what}`);
          return;
        }
      }
      assert.fail(`Tab never reached ${what}`);
    };

    assert.equal((await page.evaluate(focus)).what, 'start');
    await tabTo('settings');
    await page.press('Enter');
    await state(page, 'SETTINGS');
    await tabTo('theme');
    await page.press('ArrowRight');
    assert.equal(await page.evaluate('document.documentElement.dataset.theme'), 'light');
    await page.press('Escape');
    await state(page, 'MENU');
    assert.equal((await page.evaluate(focus)).what, 'settings');
    await tabTo('start');
    await page.press('Enter');
    await state(page, 'READY');
    await page.press(' ');
    await state(page, 'PLAYING');
    await page.press('Escape');
    await state(page, 'PAUSED');
    assert.equal((await page.evaluate(focus)).what, 'resume');
    await tabTo('settings');
    await page.press('Enter');
    await state(page, 'SETTINGS');
    await page.press('Escape');
    await state(page, 'PAUSED');
    await tabTo('exit');
    await page.press('Enter');
    await page.waitFor('document.querySelector("dialog[data-dialog=confirm]").open');
    assert.equal((await page.evaluate(focus)).what, 'cancel', 'the safe answer is focused first');
    await page.press('Enter');
    assert.equal(await page.evaluate('window.__apocalypse.states.current'), 'PAUSED');
    await tabTo('exit');
    await page.press('Enter');
    await tabTo('accept');
    await page.press('Enter');
    await state(page, 'MENU');
  });

  it('names every control and gives touch targets room', async () => {
    const page = await openPage({ width: 390, height: 844, mobile: true, language: 'ar' });
    const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, input, canvas[tabindex]')].filter((element) => {
      if (element.hasAttribute('data-confirm') || element.closest('[data-result-title]')) return false;
      const name = element.getAttribute('aria-label') || element.textContent.trim()
        || [...(element.labels ?? [])].map((node) => node.textContent.trim()).join('');
      return !name;
    }).map((element) => element.outerHTML.slice(0, 80)));
    assert.deepEqual(unnamed, []);

    const small = () => [...document.querySelectorAll('button, .segmented__option, .switch, .range')]
      .filter((element) => element.getClientRects().length)
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.height < 39.5 || box.width < 39.5;
      }).map((element) => element.outerHTML.slice(0, 80));
    await page.settle();
    assert.deepEqual(await page.evaluate(small), []);
    await page.click('[data-action="settings"]');
    await page.settle();
    assert.deepEqual(await page.evaluate(small), []);
    await page.click('[data-screen="settings"] [data-action="back"]');
    await page.click('[data-action="start"]');
    await page.settle();
    assert.deepEqual(await page.evaluate(small), []);
  });

  it('pauses on phone rotation and follows system theme and language changes mid-game', async () => {
    const page = await openPage({ width: 390, height: 844, mobile: true });
    await page.click('[data-action="start"]');
    await page.evaluate('window.__apocalypse.engine.launch()');
    await sleep(200);
    await page.setViewport(844, 390, { mobile: true });
    await state(page, 'PAUSED', 4000);
    await page.click('[data-action="resume"]');
    await state(page, 'PLAYING', 4000);

    const look = () => ({
      hud: getComputedStyle(document.querySelector('.stat')).backgroundColor,
      field: [...document.getElementById('game-canvas').getContext('2d').getImageData(2, 2, 1, 1).data].join(),
      bricks: window.__apocalypse.engine.board.bricks.length,
      level: window.__apocalypse.engine.levelNumber,
    });
    const dark = await page.evaluate(look);
    await page.emulateMedia({ 'prefers-color-scheme': 'light', pointer: 'coarse' });
    await sleep(150);
    const light = await page.evaluate(look);
    assert.notEqual(light.hud, dark.hud);
    assert.notEqual(light.field, dark.field);
    assert.equal(light.level, dark.level);
    await page.evaluate(() => window.__apocalypse.preferences.set('language', 'ar'));
    assert.equal(await page.evaluate('window.__apocalypse.states.current'), 'PLAYING');
    assert.match(await page.evaluate(() => document.querySelector('.stat dt').textContent), /[؀-ۿ]/);
  });

  it('shows the start-up notice only when opened as a file', async () => {
    const page = await openPage();
    assert.equal(await page.evaluate(() => document.getElementById('boot-notice').hidden), true);
    const { PROJECT_ROOT } = await import('./harness.mjs');
    const file = await browser.newPage();
    await file.setViewport(800, 600);
    await file.goto(new URL('index.html', `file://${PROJECT_ROOT}`).href, { waitForApp: false });
    await sleep(300);
    assert.equal(await file.evaluate(() => document.getElementById('boot-notice').hidden), false);
    await file.close();
  });
});
