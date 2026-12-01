import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { launchBrowser, sleep, startServer } from './harness.mjs';

const SHOTS = process.env.SHOT_DIR ?? 'tests/.shots';
const documentInfo = () => ({
  lang: document.documentElement.lang,
  dir: document.documentElement.dir,
  theme: document.documentElement.dataset.theme,
  start: document.querySelector('[data-action="start"]').textContent,
});

/** Visible elements of the current screen that stick out of the viewport. */
const overflowReport = () => {
  const screen = [...document.querySelectorAll('[data-screen]')].find((element) => !element.hidden);
  return [...screen.querySelectorAll('button, label, h1, h2, p, li, input')]
    .filter((element) => element.getClientRects().length && !element.closest('.visually-hidden'))
    .filter((element) => {
      const box = element.getBoundingClientRect();
      return box.left < -0.5 || box.right > window.innerWidth + 0.5;
    })
    .map((element) => element.outerHTML.slice(0, 80))
    .concat(screen.scrollWidth > screen.clientWidth ? ['screen scrolls sideways'] : []);
};

describe('settings, languages and themes', () => {
  let server;
  let browser;
  const pages = [];

  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()));
  });

  async function openPage({ languages = ['en-US'], scheme = 'dark', width = 1366, height = 768, motion = 'no-preference', init } = {}) {
    const page = await browser.newPage();
    pages.push(page);
    await page.setViewport(width, height, { mobile: width < 700 });
    await page.emulateMedia({ 'prefers-color-scheme': scheme, 'prefers-reduced-motion': motion });
    await page.setLanguages(languages);
    if (init) await page.addInitScript(init);
    await page.goto(server.url);
    return page;
  }

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
  });

  after(async () => {
    await browser?.close();
    await server?.close();
  });

  for (const [languages, lang, dir, start] of [
    [['ar-MA', 'fr'], 'ar', 'rtl', 'ابدأ اللعب'],
    [['fr-FR'], 'fr', 'ltr', 'Jouer'],
    [['en-GB'], 'en', 'ltr', 'Start game'],
    [['es-ES'], 'en', 'ltr', 'Start game'],
  ]) {
    it(`detects ${languages[0]} on first visit`, async () => {
      const page = await openPage({ languages });
      assert.deepEqual(await page.evaluate(documentInfo), { lang, dir, theme: 'dark', start });
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.warnings, []);
    });
  }

  it('detects the light theme and follows device changes until a manual choice', async () => {
    const page = await openPage({ scheme: 'light' });
    assert.equal((await page.evaluate(documentInfo)).theme, 'light');
    await page.emulateMedia({ 'prefers-color-scheme': 'dark' });
    await page.waitFor('document.documentElement.dataset.theme === "dark"');
    assert.equal(await page.evaluate(() => document.querySelector('input[name="menu-theme"][value="dark"]').checked), true);

    await page.click('input[name="menu-theme"][value="light"]');
    assert.equal((await page.evaluate(documentInfo)).theme, 'light');
    await page.emulateMedia({ 'prefers-color-scheme': 'light' });
    await page.emulateMedia({ 'prefers-color-scheme': 'dark' });
    await sleep(100);
    assert.equal((await page.evaluate(documentInfo)).theme, 'light', 'manual theme must win');
    await page.reload();
    assert.equal((await page.evaluate(documentInfo)).theme, 'light', 'manual theme must persist');
  });

  it('saves a manual language and prefers it over the device language', async () => {
    const page = await openPage({ languages: ['fr-FR'] });
    await page.click('input[name="menu-language"][value="ar"]');
    assert.deepEqual(await page.evaluate(documentInfo), { lang: 'ar', dir: 'rtl', theme: 'dark', start: 'ابدأ اللعب' });
    await page.reload();
    assert.equal((await page.evaluate(documentInfo)).lang, 'ar');
    await page.click('[data-action="settings"]');
    await page.click('input[name="settings-language"][value="en"]');
    assert.equal((await page.evaluate(documentInfo)).dir, 'ltr');
    await page.click('[data-action="reset-device"]');
    assert.equal((await page.evaluate(documentInfo)).lang, 'fr');
    assert.deepEqual(page.errors, []);
  });

  it('persists every audio and gameplay setting', async () => {
    const page = await openPage();
    await page.click('[data-action="settings"]');
    await page.evaluate(() => {
      for (const [name, value] of [['masterVolume', '0.35'], ['sfxVolume', '0.4'], ['musicVolume', '0.2'], ['ballSpeed', '1.2'], ['paddleSensitivity', '1.6']]) {
        const input = document.querySelector(`[data-setting="${name}"]`);
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    for (const name of ['music', 'muted', 'screenShake', 'effects']) {
      await page.click(`[data-setting="${name}"]`);
    }
    await page.click('input[name="settings-difficulty"][value="hard"]');
    await page.reload();
    await page.click('[data-action="settings"]');
    const state = await page.evaluate(() => ({
      ranges: [...document.querySelectorAll('[data-screen="settings"] input[type="range"]')].map((input) => input.value),
      switches: [...document.querySelectorAll('[data-screen="settings"] input[type="checkbox"]')].map((input) => input.checked),
      difficulty: document.querySelector('input[name="settings-difficulty"]:checked').value,
      output: document.querySelector('[data-setting-output="masterVolume"]').textContent,
    }));
    assert.deepEqual(state, {
      ranges: ['0.35', '0.4', '0.2', '1.2', '1.6'],
      switches: [false, true, false, false],
      difficulty: 'hard',
      output: '35%',
    });
  });

  it('starts with shake and effects off when reduced motion is requested', async () => {
    const page = await openPage({ motion: 'reduce' });
    await page.click('[data-action="settings"]');
    assert.deepEqual(await page.evaluate(() => [
      document.querySelector('[data-setting="screenShake"]').checked,
      document.querySelector('[data-setting="effects"]').checked,
      document.querySelector('[data-reduced-motion-note]').hidden,
    ]), [false, false, false]);
  });

  it('works when localStorage is unavailable', async () => {
    const page = await openPage({
      languages: ['fr'],
      init: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });`,
    });
    await page.click('input[name="menu-theme"][value="light"]');
    await page.click('input[name="menu-language"][value="en"]');
    assert.equal((await page.evaluate(documentInfo)).theme, 'light');
    await page.click('[data-action="settings"]');
    assert.equal(await page.evaluate(() => document.querySelector('[data-storage-warning]').hidden), false);
    assert.deepEqual(page.errors, []);
  });

  for (const language of ['ar', 'fr', 'en']) {
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1366, 768]]) {
      it(`${language} pages fit at ${width}x${height} in both themes`, async () => {
        const page = await openPage({ languages: [language], width, height });
        for (const theme of ['dark', 'light']) {
          await page.emulateMedia({ 'prefers-color-scheme': theme });
          await page.waitFor((value) => document.documentElement.dataset.theme === value, { args: [theme] });
          for (const action of [null, 'settings', 'how-to-play', 'about']) {
            if (action) await page.click(`[data-action="${action}"]`);
            assert.deepEqual(await page.evaluate(overflowReport), [], `${action ?? 'menu'} ${theme}`);
            await page.screenshot(`${SHOTS}/${language}-${theme}-${action ?? 'menu'}-${width}x${height}.png`);
            if (action) await page.click('[data-screen]:not([hidden]) [data-action="back"]');
          }
        }
        assert.deepEqual(page.errors, []);
        assert.deepEqual(page.warnings, []);
      });
    }
  }
});
