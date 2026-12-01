import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { launchBrowser, startServer } from './harness.mjs';

const visibleScreen = () => [...document.querySelectorAll('[data-screen]')]
  .filter((screen) => !screen.hidden).map((screen) => screen.dataset.screen).join(',');

describe('foundation and main menu', () => {
  let server;
  let browser;
  let page;

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.setViewport(1366, 768);
    await page.goto(server.url);
  });

  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it('boots without console errors or missing translations', () => {
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.warnings, []);
  });

  it('shows every main menu element', async () => {
    const missing = await page.evaluate(() => [
      '.brand__emblem svg', '.brand__wordmark svg', '.brand__tagline', '.backdrop__watermark svg',
      '#backdrop-canvas', '[data-action="start"]', '[data-action="settings"]',
      '[data-action="how-to-play"]', '[data-action="about"]', '[data-best-score]',
      '.screen--menu [data-version]',
    ].filter((selector) => !document.querySelector(selector)?.getClientRects().length));
    assert.deepEqual(missing, []);
    assert.equal(await page.evaluate(visibleScreen), 'menu');
  });

  it('animates the background', async () => {
    const snapshot = () => document.getElementById('backdrop-canvas').toDataURL();
    const first = await page.evaluate(snapshot);
    await page.waitFor((previous) => document.getElementById('backdrop-canvas').toDataURL() !== previous, { args: [first] });
  });

  for (const [action, screen] of [['how-to-play', 'howto'], ['settings', 'settings'], ['about', 'about']]) {
    it(`opens ${screen} and returns with focus on the opener`, async () => {
      await page.click(`[data-action="${action}"]`);
      assert.equal(await page.evaluate(visibleScreen), screen);
      await page.click(`[data-screen="${screen}"] [data-action="back"]`);
      assert.equal(await page.evaluate(visibleScreen), 'menu');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.action), action);
    });
  }

  it('starts a game from the start button', async () => {
    await page.click('[data-action="start"]');
    assert.equal(await page.evaluate(visibleScreen), 'game');
  });

  for (const [width, height, mobile] of [[320, 568, true], [360, 640, true], [390, 844, true], [844, 390, true], [768, 1024, true], [1366, 768, false], [2560, 1440, false]]) {
    it(`fits the menu at ${width}x${height} without horizontal overflow`, async () => {
      await page.setViewport(width, height, { mobile });
      await page.reload();
      const report = await page.evaluate(() => {
        const screen = document.querySelector('[data-screen="menu"]');
        const outside = [...screen.querySelectorAll('button, .brand__wordmark, .best-score')].filter((element) => {
          const box = element.getBoundingClientRect();
          return box.left < -0.5 || box.right > window.innerWidth + 0.5;
        }).length;
        return {
          outside,
          scrollsSideways: screen.scrollWidth > screen.clientWidth || document.documentElement.scrollWidth > window.innerWidth,
          startVisible: document.querySelector('[data-action="start"]').getBoundingClientRect().bottom <= window.innerHeight,
        };
      });
      assert.deepEqual(report, { outside: 0, scrollsSideways: false, startVisible: true });
      await page.screenshot(`${process.env.SHOT_DIR ?? 'tests/.shots'}/menu-${width}x${height}.png`);
    });
  }

  it('is still free of console errors', () => {
    assert.deepEqual(page.errors, []);
  });
});
