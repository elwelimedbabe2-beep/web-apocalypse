import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';
const TYPES = ['html', 'css', 'javascript', 'database', 'firewall', 'virus', 'explosive', 'electric', 'invisible', 'regeneration'];

describe('smart bricks in the browser', () => {
  let server;
  let browser;
  let page;

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.setViewport(1000, 900);
    await page.setLanguages(['en']);
    await page.goto(`${server.url}?debug`);
  });
  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it('illustrates all ten types in the guide', async () => {
    await page.click('[data-action="how-to-play"]');
    const entries = await page.evaluate(() => [...document.querySelectorAll('[data-brick-codex] li')].map((item) => {
      const canvas = item.querySelector('canvas');
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let index = 3; index < pixels.length; index += 4) painted += pixels[index] > 0 ? 1 : 0;
      return { name: item.querySelector('h3').textContent, image: canvas.toDataURL(), painted: painted / (pixels.length / 4) };
    }));
    assert.equal(entries.length, 10);
    assert.equal(new Set(entries.map((entry) => entry.image)).size, 10, 'every type looks different');
    for (const entry of entries) assert.ok(entry.name.length > 1 && entry.painted > 0.3, entry.name);
    await page.evaluate(() => document.querySelector('[data-brick-codex]').scrollIntoView());
    await page.screenshot(`${SHOTS}/codex.png`);
    await page.click('[data-screen="howto"] [data-action="back"]');
  });

  it('renders and animates every type and state while playing', async () => {
    await page.click('[data-action="start"]');
    await page.evaluate((types) => {
      const { engine, states } = window.__apocalypse;
      const originals = [...engine.board.bricks];
      originals.forEach((brick, index) => {
        if (index % 2 === 0) engine.world.transform(brick, types[(index / 2) % types.length]);
      });
      engine.launch();
      // Keep the ball alive so behaviours run for a while.
      window.__keeper = setInterval(() => {
        if (!states.is('PLAYING')) return;
        for (const ball of engine.balls) Object.assign(ball, { x: 360, y: 760, dirX: 0.5, dirY: -0.86 });
      }, 30);
    }, TYPES);
    await sleep(2500);
    // Damage states: one hit on everything shows cracks, shields and chains.
    await page.evaluate(() => {
      const { engine } = window.__apocalypse;
      for (const type of ['css', 'database', 'firewall', 'virus', 'regeneration', 'javascript']) {
        const brick = engine.board.bricks.find((entry) => entry.type === type);
        if (brick) engine.damage.damage(brick, { source: 'ball', amount: 1 });
      }
    });
    await sleep(5200);
    await page.screenshot(`${SHOTS}/bricks-live.png`);
    assert.ok(await page.evaluate(() => window.__apocalypse.engine.board.bricks.some((brick) => brick.infection)), 'infection visible');
    await sleep(3000);
    await page.evaluate(() => {
      const { engine } = window.__apocalypse;
      const brick = engine.board.bricks.find((entry) => entry.type === 'explosive');
      if (brick) engine.damage.damage(brick, { source: 'ball', amount: 1 });
    });
    await sleep(600);
    await page.evaluate(() => clearInterval(window.__keeper));
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.warnings, []);
  });
});
