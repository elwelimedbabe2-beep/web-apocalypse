import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';

/** Installs a paddle bot inside the page so levels play themselves. */
const installBot = () => {
  const { engine, states } = window.__apocalypse;
  const canvas = document.getElementById('game-canvas');
  let aim = 0;
  window.__bot = setInterval(() => {
    if (states.is('READY')) engine.launch();
    if (!states.is('PLAYING')) return;
    engine.lives = 99;
    const ball = [...engine.balls].sort((a, b) => b.y * Math.sign(b.dirY) - a.y * Math.sign(a.dirY))[0];
    if (!ball) return;
    aim = (aim + 0.004) % 1.4;
    const box = canvas.getBoundingClientRect();
    const x = ball.x - (aim - 0.7) * (engine.paddle.width / 2);
    document.querySelector('[data-screen="game"]').dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerType: 'mouse', clientX: box.left + (x / 720) * box.width,
    }));
  }, 16);
};

/** Frame intervals measured by the browser itself over a period. */
const measureFrames = (milliseconds) => new Promise((resolve) => {
  const intervals = [];
  let last = null;
  const start = performance.now();
  const tick = (time) => {
    if (last !== null) intervals.push(time - last);
    last = time;
    if (time - start < milliseconds) requestAnimationFrame(tick);
    else {
      intervals.sort((a, b) => a - b);
      resolve({
        frames: intervals.length,
        median: intervals[Math.floor(intervals.length / 2)],
        p95: intervals[Math.floor(intervals.length * 0.95)],
      });
    }
  };
  requestAnimationFrame(tick);
});

describe('levels, effects and sound in the browser', () => {
  let server;
  let browser;
  const pages = [];

  async function openGame({ width = 1366, height = 768, mobile = false, scale = 1, languages = ['en'] } = {}) {
    const page = await browser.newPage();
    pages.push(page);
    await page.setViewport(width, height, { mobile, scale });
    await page.emulateMedia({ 'prefers-color-scheme': 'dark' });
    await page.setLanguages(languages);
    await page.goto(`${server.url}?debug`);
    return page;
  }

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

  it('creates audio only after a gesture and plays through Web Audio', async () => {
    const page = await openGame();
    assert.equal(await page.evaluate('window.__apocalypse.audio.context'), null);
    await page.click('[data-action="start"]');
    await page.waitFor('window.__apocalypse.audio.context?.state === "running"');
    await page.press(' ');
    await sleep(700);
    const played = await page.evaluate('window.__apocalypse.audio.played');
    assert.ok(played.launch >= 1, JSON.stringify(played));
    await page.waitFor('window.__apocalypse.audio.context.currentTime > 0.3');
  });

  it('renders every sound recipe to audible, unclipped samples', async () => {
    const page = await openGame();
    const peaks = await page.evaluate(async () => {
      const { AudioManager } = await import('/js/systems/audio-manager.js');
      const { SOUNDS } = await import('/js/systems/sound-library.js');
      const values = { masterVolume: 1, sfxVolume: 1, musicVolume: 1, muted: false, music: true };
      const result = {};
      for (const name of [...Object.keys(SOUNDS), 'music']) {
        const offline = new OfflineAudioContext(1, 44100 * 2, 44100);
        // Offline contexts report "suspended" until rendering starts.
        Object.defineProperty(offline, 'state', { get: () => 'running' });
        const audio = new AudioManager({ preferences: { get: (key) => values[key] }, createContext: () => offline });
        audio.unlock();
        if (name === 'music') audio.update();
        else audio.play(name);
        const samples = (await offline.startRendering()).getChannelData(0);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        result[name] = peak;
      }
      return result;
    });
    for (const [name, peak] of Object.entries(peaks)) {
      assert.ok(peak > 0.005 && peak <= 1, `${name}: ${peak}`);
    }
  });

  it('plays each of the six levels and moves between them', async (t) => {
    const page = await openGame();
    await page.click('[data-action="start"]');
    await page.settle();
    for (let level = 1; level <= 6; level += 1) {
      assert.equal(await page.evaluate('document.querySelector(\'[data-hud="level"]\').textContent'), `${level}/6`);
      await sleep(1300);
      await page.screenshot(`${SHOTS}/level-${level}.png`);
      await page.evaluate(installBot);
      await sleep(2800);
      await page.screenshot(`${SHOTS}/level-${level}-action.png`);
      assert.ok(await page.evaluate('window.__apocalypse.engine.scoring.score') > 0);
      await page.evaluate(() => {
        // Finish the level quickly through the real damage path.
        clearInterval(window.__bot);
        const { engine, states } = window.__apocalypse;
        if (states.is('READY')) engine.launch();
        for (const brick of [...engine.board.bricks].slice(1)) {
          brick.visibility = 1;
          const shield = brick.ability('shield');
          if (shield) shield.charges = 0;
          engine.damage.damage(brick, { source: 'ball', amount: 99 });
        }
        for (const brick of [...engine.board.bricks]) {
          brick.visibility = 1;
          const shield = brick.ability('shield');
          if (shield) shield.charges = 0;
          engine.damage.damage(brick, { source: 'ball', amount: 99 });
        }
      });
      await page.waitFor('window.__apocalypse.states.current === "LEVEL_COMPLETED"');
      await sleep(500);
      const summary = await page.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        return {
          dialog: dialog?.dataset.dialog,
          title: dialog.querySelector('[data-result-title]').textContent,
          next: !dialog.querySelector('[data-action="next-level"]').hidden,
          total: dialog.querySelector('[data-result="total"]').textContent,
        };
      });
      assert.equal(summary.dialog, 'complete');
      assert.notEqual(summary.total, '0');
      assert.equal(summary.next, level < 6);
      await page.screenshot(`${SHOTS}/complete-${level}.png`);
      if (level < 6) await page.click('dialog[open] [data-action="next-level"]');
      else assert.equal(summary.title, 'System restored');
    }
    await page.click('dialog[open] [data-action="play-again"]');
    await page.waitFor('window.__apocalypse.states.current === "READY"');
    assert.deepEqual(await page.evaluate('[window.__apocalypse.engine.levelNumber, window.__apocalypse.engine.scoring.score]'), [1, 0]);
  });

  for (const [name, options, throttle, limit] of [
    ['desktop', { width: 1920, height: 1080 }, 1, 22],
    ['high-density phone with a 4x slower CPU', { width: 390, height: 844, mobile: true, scale: 3 }, 4, 36],
  ]) {
    it(`holds a steady frame rate during chaos on ${name}`, async (t) => {
      const page = await openGame(options);
      await page.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      await page.click('[data-action="start"]');
      await page.evaluate(() => {
        const { engine, states } = window.__apocalypse;
        for (let level = 0; level < 5; level += 1) engine.startGame(5);
        engine.launch();
        window.__chaos = setInterval(() => {
          if (!states.is('PLAYING')) return;
          engine.lives = 99;
          for (const type of ['multiball', 'laser']) engine.powerUps.activate(type, engine);
          for (const ball of engine.balls) if (ball.y > 780) ball.dirY = -Math.abs(ball.dirY);
          const brick = engine.board.bricks[0];
          // A constant stream of explosions and arcs.
          window.__apocalypse.events.emit('explosion', { x: 360, y: 300, chainDepth: 2 });
          window.__apocalypse.events.emit('electric', { arcs: [{ x1: 100, y1: 200, x2: 600, y2: 400 }] });
          if (brick && engine.board.bricks.length > 20) window.__apocalypse.events.emit('brick:destroyed', { brick, hit: {}, points: 1 });
        }, 120);
      });
      const report = await page.evaluate(measureFrames, 4000);
      const load = await page.evaluate('({ particles: window.__apocalypse.effects.particles.count, balls: window.__apocalypse.engine.balls.length })');
      await page.screenshot(`${SHOTS}/chaos-${options.width}.png`);
      await page.evaluate('clearInterval(window.__chaos)');
      await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      t.diagnostic(`median ${report.median.toFixed(1)} ms, p95 ${report.p95.toFixed(1)} ms over ${report.frames} frames; ${load.particles} particles, ${load.balls} balls`);
      assert.ok(load.particles > 100 && load.particles <= 360);
      assert.ok(report.median <= limit, `median frame ${report.median} ms`);
    });
  }

  it('stops particles and shake when they are switched off', async () => {
    const page = await openGame();
    await page.click('[data-action="settings"]');
    await page.click('[data-setting="effects"]');
    await page.click('[data-setting="screenShake"]');
    await page.click('[data-screen="settings"] [data-action="back"]');
    await page.click('[data-action="start"]');
    await page.evaluate(() => {
      const { engine, events } = window.__apocalypse;
      engine.launch();
      events.emit('explosion', { x: 360, y: 300, chainDepth: 1 });
      engine.damage.damage(engine.board.bricks[0], { source: 'ball', amount: 9 });
    });
    await sleep(80);
    assert.deepEqual(await page.evaluate(() => {
      const { effects } = window.__apocalypse;
      return [effects.particles.count, effects.rings.length, effects.shake.x, effects.shake.y, effects.texts.length > 0];
    }), [0, 0, 0, 0, true]);
  });

  it('keeps exactly one frame callback pending through many restarts', async () => {
    const page = await openGame();
    await page.evaluate(() => {
      const original = window.requestAnimationFrame.bind(window);
      window.__requests = 0;
      window.requestAnimationFrame = (callback) => { window.__requests += 1; return original(callback); };
    });
    const perFrame = () => new Promise((resolve) => {
      const start = window.__requests;
      let frames = 0;
      const native = Object.getPrototypeOf(window).requestAnimationFrame ?? null;
      const step = () => { frames += 1; if (frames < 30) setTimeout(step, 16); else resolve(window.__requests - start); };
      step();
      return native;
    });
    await page.click('[data-action="start"]');
    const before = await page.evaluate(perFrame);
    for (let round = 0; round < 15; round += 1) {
      await page.evaluate(() => { const { engine, states, game } = window.__apocalypse; engine.launch(); game.pause(); engine.restartLevel(); engine.launch(); game.pause(); engine.endSession(); states.transition('MENU'); });
      await page.click('[data-action="start"]');
    }
    const after = await page.evaluate(perFrame);
    assert.ok(after <= before * 1.5 + 5, `frame requests grew from ${before} to ${after}`);
    const listeners = await page.evaluate(() => ['brick:destroyed', 'level:loaded', 'life:lost'].map((name) => window.__apocalypse.events.listenerCount(name)));
    await page.evaluate(() => { const { engine, states, game } = window.__apocalypse; game.pause(); engine.endSession(); states.transition('MENU'); });
    await page.click('[data-action="start"]');
    assert.deepEqual(await page.evaluate(() => ['brick:destroyed', 'level:loaded', 'life:lost'].map((name) => window.__apocalypse.events.listenerCount(name))), listeners);
  });
});
