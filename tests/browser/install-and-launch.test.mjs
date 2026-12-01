/**
 * Runs the launchers for real and checks installing and offline play in Chrome.
 * The start.command tests need macOS. The serve.ps1 tests run only when a
 * PowerShell is available (set PWSH_PATH).
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { launchBrowser, PROJECT_ROOT, sleep, startServer } from './harness.mjs';

const GAME_FILES = ['index.html', 'manifest.json', 'sw.js', 'assets', 'css', 'js'];
const MAC = process.platform === 'darwin';
const PWSH = process.env.PWSH_PATH;

/** A copy of the game in a folder with spaces and non-Latin characters. */
async function copyGame() {
  const base = await mkdtemp(join(tmpdir(), 'apocalypse-'));
  const folder = join(base, 'لعبة Web Apocalypse (copie)');
  for (const name of [...GAME_FILES, 'start.command', 'tools']) {
    await cp(join(PROJECT_ROOT, name), join(folder, name), { recursive: true });
  }
  return { base, folder };
}

async function until(check, message, timeout = 15000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) assert.fail(`Timed out: ${typeof message === 'function' ? message() : message}`);
    await sleep(80);
  }
}

/** GET without any URL normalisation, so hostile paths reach the server as written. */
function rawGet(port, path) {
  return new Promise((resolve, reject) => {
    request({ host: 'localhost', port, path, timeout: 5000 }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }));
    }).on('error', reject).end();
  });
}

const reachable = (url) => fetch(url, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);

/** Command lines of any game server still running on this machine. */
const serverProcesses = () => (process.platform === 'win32' ? ''
  : spawnSync('pgrep', ['-fl', 'tools/serve\\.(py|rb|ps1)'], { encoding: 'utf8' }).stdout.trim());

/** A decoy program on `port` that is not the game. */
async function occupy(port) {
  const server = createServer((_, response) => response.end('<title>Something else</title>'));
  const listening = await new Promise((resolve) => {
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => resolve(true));
  });
  return () => (listening ? new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }) : null);
}

/** The address the launcher opened, plus the flag exposing the live objects. */
function debugUrl(url) {
  const address = new URL(url);
  address.searchParams.set('debug', '');
  return address.href;
}

async function openGame(browser, url) {
  const page = await browser.newPage();
  await page.goto(debugUrl(url));
  return page;
}

async function plays(page) {
  await page.click('[data-action="start"]');
  await page.settle();
  await page.press(' ');
  await page.waitFor('window.__apocalypse.engine.time > 0.3');
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.warnings, []);
}

/**
 * Loads the served game, plays for a moment and leaves the window open, since
 * closing it is what stops a launched server.
 */
async function playsInBrowser(browser, url) {
  const page = await openGame(browser, url);
  await plays(page);
  return page;
}

/** Longer than the 6 seconds a server waits after its last window closes. */
const PAST_CLOSE_WAIT = 9000;

/** Resolves once a server has stopped by itself, and checks how long it took. */
async function stopsByItself(run, url, { atLeast = 3, atMost = 15 } = {}) {
  const started = Date.now();
  const code = await Promise.race([run.exit, sleep(atMost * 1000).then(() => 'still running')]);
  const seconds = (Date.now() - started) / 1000;
  assert.equal(code, 0, `${code} after ${seconds.toFixed(1)}s\n${run.output}`);
  assert.ok(seconds >= atLeast, `stopped too early: ${seconds.toFixed(1)}s`);
  assert.equal(await reachable(url), false, 'port still answers');
  assert.match(run.output, /server has stopped/);
  return seconds;
}

/** Closing the game must stop the server, and nothing else may. */
function closingTheGame(context) {
  describe('closing the game', () => {
    it('stops the server shortly after the tab is closed', async (t) => {
      const run = await context.launch();
      const url = await run.url();
      assert.ok(new URL(url).searchParams.has('launcher'), url);
      const page = await playsInBrowser(context.browser, url);
      await page.close();
      t.diagnostic(`server stopped ${(await stopsByItself(run, url)).toFixed(1)}s after closing`);
    });

    it('keeps serving through reloads, menus, a frozen tab and a second window', async () => {
      const run = await context.launch();
      const url = await run.url();
      const first = await playsInBrowser(context.browser, url);

      await first.reload();
      await sleep(PAST_CLOSE_WAIT);
      assert.equal(await reachable(url), true, 'after a reload');

      await first.click('[data-action="start"]');
      await first.press('Escape');
      await first.click('dialog[open] [data-action="exit"]');
      await first.click('[data-confirm="accept"]');
      await first.send('Page.setWebLifecycleState', { state: 'frozen' });
      await sleep(PAST_CLOSE_WAIT);
      assert.equal(await reachable(url), true, 'in the main menu with the tab frozen');
      await first.send('Page.setWebLifecycleState', { state: 'active' });

      const second = await openGame(context.browser, url);
      await sleep(1000);
      await first.close();
      await sleep(PAST_CLOSE_WAIT);
      assert.equal(await reachable(url), true, 'one window is still open');

      // Leaving the page in the same tab also closes the game.
      await second.send('Page.navigate', { url: 'about:blank' });
      await stopsByItself(run, url);
      await second.close();
    });

    for (const [how, end] of [['quits', 'close'], ['crashes', 'kill']]) {
      it(`stops the server when the browser ${how}`, async () => {
        const run = await context.launch();
        const url = await run.url();
        const other = await launchBrowser();
        await playsInBrowser(other, url);
        await sleep(500);
        await other[end]();
        await stopsByItself(run, url, { atLeast: 1 });
      });
    }

    it('waits for the new window after a second double-click', async () => {
      const first = await context.launch();
      const url = await first.url();
      const page = await playsInBrowser(context.browser, url);
      await page.close();
      // Double-click again while the server is about to stop.
      const second = await context.launch();
      assert.equal(await second.url(), url);
      assert.equal(await second.exit, 0);
      assert.match(second.output, /already running/);
      // A slow browser opens the new window well after the closing delay.
      await sleep(PAST_CLOSE_WAIT);
      assert.equal(await reachable(url), true, 'still waiting for the new window');
      const reopened = await playsInBrowser(context.browser, url);
      await sleep(PAST_CLOSE_WAIT);
      assert.equal(await reachable(url), true);
      await reopened.close();
      await stopsByItself(first, url);
    });
  });
}

const python = () => (process.env.PATH.split(delimiter).map((dir) => join(dir, 'python3')).find(existsSync));

describe('start.command (macOS)', { skip: !MAC && 'requires macOS' }, () => {
  const shared = {};
  let game;
  const running = [];

  /**
   * A PATH containing only the named tools, plus an `open` stand-in that records
   * the address instead of opening a window.
   */
  async function toolbox(tools, extra = {}) {
    const bin = await mkdtemp(join(game.base, 'bin-'));
    for (const [name, target] of Object.entries(tools)) symlinkSync(target, join(bin, name));
    const stubs = { open: '#!/bin/sh\necho "$1" >> "$OPEN_LOG"\n', ...extra };
    for (const [name, code] of Object.entries(stubs)) {
      writeFileSync(join(bin, name), code);
      chmodSync(join(bin, name), 0o755);
    }
    return bin;
  }

  const BASICS = {
    curl: '/usr/bin/curl', lsof: '/usr/sbin/lsof', grep: '/usr/bin/grep', seq: '/usr/bin/seq',
    sleep: '/bin/sleep', dirname: '/usr/bin/dirname', 'xcode-select': '/usr/bin/xcode-select',
    uname: '/usr/bin/uname', // needed by the system Ruby
  };
  const withPython = () => toolbox({ ...BASICS, python3: python() });
  const withRuby = () => toolbox({ ...BASICS, ruby: '/usr/bin/ruby' });

  function launch(path) {
    const log = join(game.base, `opened-${running.length}.txt`);
    // Executed directly, as Finder does: needs the shebang and execute bit.
    const child = spawn(join(game.folder, 'start.command'), [], {
      // No keyboard input: "press any key" returns at once.
      cwd: tmpdir(), detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: path, OPEN_LOG: log, HOME: process.env.HOME },
    });
    const run = { child, output: '' };
    child.stdout.on('data', (chunk) => { run.output += chunk; });
    child.stderr.on('data', (chunk) => { run.output += chunk; });
    run.exit = new Promise((resolve) => child.once('exit', resolve));
    run.opened = () => (existsSync(log) ? readFileSync(log, 'utf8').trim() : '');
    run.url = () => until(run.opened, () => `browser not opened\n${run.output}`);
    running.push(run);
    return run;
  }

  /** Signals the whole process group, as Terminal does. */
  async function stop(run, signal = 'SIGINT') {
    const url = run.opened();
    process.kill(-run.child.pid, signal);
    await run.exit;
    await until(async () => !(await reachable(url)), `server survived ${signal}`);
  }

  before(async () => {
    game = await copyGame();
    shared.browser = await launchBrowser();
  });
  after(async () => {
    for (const run of running) {
      try { process.kill(-run.child.pid, 'SIGKILL'); } catch { /* already gone */ }
    }
    await shared.browser?.close();
    await rm(game.base, { recursive: true, force: true });
  });
  afterEach(() => {
    assert.equal(serverProcesses(), '', 'a server process was left running');
  });

  for (const signal of ['SIGINT', 'SIGHUP']) {
    it(`serves with Python, opens the game and stops on ${signal}`, async () => {
      const run = launch(await withPython());
      const url = await run.url();
      assert.match(url, /^http:\/\/localhost:80\d\d\/\?launcher$/);
      const page = await playsInBrowser(shared.browser, url);
      assert.match(run.output, /is running at/);
      await stop(run, signal);
      // The open game goes on, and gives up reconnecting after a few tries.
      const time = await page.evaluate('window.__apocalypse.engine.time');
      await sleep(5000);
      assert.ok(await page.evaluate('window.__apocalypse.engine.time') > time);
      assert.ok(page.errors.length <= 3, page.errors.join('\n'));
      await page.close();
    });
  }

  it('accepts connections from this computer only', async (t) => {
    const lan = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
    if (!lan) return t.skip('no network interface');
    const run = launch(await withPython());
    const url = new URL(await run.url());
    assert.equal(await reachable(`http://${lan.address}:${url.port}/`), false);
    await stop(run);
  });

  it('ignores the python3 placeholder when developer tools are missing', async () => {
    // /usr/bin comes after the stand-in xcode-select, which reports no tools.
    const bin = await toolbox({ ruby: '/usr/bin/ruby' }, { 'xcode-select': '#!/bin/sh\nexit 2\n' });
    const run = launch([bin, '/usr/bin', '/bin', '/usr/sbin'].join(delimiter));
    const url = await run.url();
    const response = await fetch(url);
    assert.match(response.headers.get('server') ?? '', /WEBrick/);
    await stop(run);
  });

  it('moves to the next port when another program holds 8000', async () => {
    const release = await occupy(8000);
    try {
      const run = launch(await withPython());
      const url = await run.url();
      assert.notEqual(new URL(url).port, '8000');
      assert.match(await (await fetch(url)).text(), /<title>WEB APOCALYPSE<\/title>/);
      await stop(run);
    } finally {
      await release();
    }
  });

  it('explains what to install when no server is available', async () => {
    const run = launch(await toolbox(BASICS));
    assert.equal(await run.exit, 1);
    assert.match(run.output, /Python 3 or Ruby is needed/);
    assert.equal(run.opened(), '');
  });

  for (const [name, path] of [['Python', withPython], ['Ruby', withRuby]]) {
    describe(`with ${name}`, () => {
      closingTheGame({
        get browser() { return shared.browser; },
        launch: async () => launch(await path()),
      });
    });
  }
});

/** Dot-sources serve.ps1 with Start-Process replaced by a recorder. */
function launchPowerShell(folder) {
  const script = join(folder, 'tools', 'serve.ps1').replaceAll("'", "''");
  const command = `function Start-Process($target) { Write-Host "OPEN $target" }; . '${script}'`;
  const child = spawn(PWSH, ['-NoProfile', '-NonInteractive', '-Command', command]);
  const run = { child, output: '' };
  child.stdout.on('data', (chunk) => { run.output += chunk; });
  child.stderr.on('data', (chunk) => { run.output += chunk; });
  run.exit = new Promise((resolve) => child.once('exit', resolve));
  run.url = () => until(() => run.output.match(/OPEN (\S+)/)?.[1], () => `not started\n${run.output}`, 30000);
  return run;
}

describe('tools/serve.ps1 (PowerShell)', { skip: !PWSH && 'set PWSH_PATH to run' }, () => {
  const shared = {};
  let game;
  const children = [];

  function launch() {
    const run = launchPowerShell(game.folder);
    children.push(run.child);
    return run;
  }

  before(async () => {
    game = await copyGame();
    shared.browser = await launchBrowser();
  });
  after(async () => {
    for (const child of children) child.kill('SIGKILL');
    await shared.browser?.close();
    await rm(game.base, { recursive: true, force: true });
  });
  afterEach(() => {
    assert.equal(serverProcesses(), '', 'a server process was left running');
  });

  it('serves a playable game with the right content types and stays inside its folder', async () => {
    writeFileSync(join(game.base, 'secret.txt'), 'outside the game');
    const run = launch();
    const url = await run.url();
    const { port } = new URL(url);
    const page = await playsInBrowser(shared.browser, url);

    for (const [path, type] of [['/', 'text/html'], ['/js/main.js', 'text/javascript'], ['/css/main.css', 'text/css'],
      ['/manifest.json', 'application/json'], ['/assets/icons/favicon.svg', 'image/svg+xml'], ['/assets/icons/icon-192.png', 'image/png']]) {
      const response = await rawGet(port, path);
      assert.equal(response.status, 200, path);
      assert.ok(response.headers['content-type'].startsWith(type), `${path}: ${response.headers['content-type']}`);
    }
    for (const path of ['/missing.js', '/../secret.txt', '/..%2Fsecret.txt', '/%2e%2e%2fsecret.txt', '/..%5Csecret.txt', '/js']) {
      const response = await rawGet(port, path);
      assert.notEqual(response.status, 200, path);
      assert.ok(!response.body.includes('outside the game'), path);
    }
    assert.equal((await rawGet(port, '/')).status, 200, 'still alive after bad requests');
    await page.close();
    await stopsByItself(run, url);
  });

  it('moves to the next port when another program holds 8000', async () => {
    const release = await occupy(8000);
    try {
      const run = launch();
      const url = await run.url();
      assert.notEqual(new URL(url).port, '8000');
      assert.equal(await reachable(url), true);
      run.child.kill();
      await run.exit;
    } finally {
      await release();
    }
  });

  closingTheGame({
    get browser() { return shared.browser; },
    launch: async () => launch(),
  });
});

describe('a server nobody connects to', { skip: !MAC && 'requires macOS' }, () => {
  it('stops by itself after about 90 seconds', { timeout: 130000 }, async (t) => {
    const game = await copyGame();
    const direct = (command, args, env) => {
      const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: 'ignore' });
      return { child, exit: new Promise((resolve) => child.once('exit', resolve)) };
    };
    const servers = {
      Python: direct(python(), [join(game.folder, 'tools/serve.py'), '8011']),
      Ruby: direct('/usr/bin/ruby', [join(game.folder, 'tools/serve.rb'), '8012'], { LC_ALL: 'en_US.UTF-8' }),
      ...(PWSH ? { PowerShell: launchPowerShell(game.folder) } : {}),
    };
    const started = Date.now();
    try {
      await Promise.all(Object.entries(servers).map(async ([name, server]) => {
        const code = await server.exit;
        const seconds = (Date.now() - started) / 1000;
        t.diagnostic(`${name} stopped after ${seconds.toFixed(0)}s`);
        assert.equal(code, 0, name);
        assert.ok(seconds > 80 && seconds < 110, `${name}: ${seconds}s`);
      }));
      assert.equal(serverProcesses(), '');
    } finally {
      for (const server of Object.values(servers)) server.child.kill('SIGKILL');
      await rm(game.base, { recursive: true, force: true });
    }
  });
});

describe('installable app in Chrome', () => {
  let game;
  let server;
  let browser;
  let page;

  before(async () => {
    game = await copyGame();
    server = await startServer(game.folder);
    browser = await launchBrowser();
    page = await browser.newPage({ isolated: false });
    await page.setViewport(390, 844, { mobile: true });
    await page.setLanguages(['en']);
    await page.goto(server.url);
  });
  after(async () => {
    await browser?.close();
    await server?.close().catch(() => {});
    await rm(game.base, { recursive: true, force: true });
  });

  it('passes Chrome’s installability checks', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitFor(() => navigator.serviceWorker.controller !== null);
    const manifest = await page.send('Page.getAppManifest');
    assert.ok(manifest.url.endsWith('manifest.json'));
    assert.deepEqual(manifest.errors, []);
    const { installabilityErrors } = await page.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors, []);
  });

  it('saves the whole game during installation', async () => {
    const expected = [...readFileSync(join(game.folder, 'sw.js'), 'utf8').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].length;
    await page.waitFor(async (count) => (await (await caches.open('web-apocalypse-v1')).keys()).length === count, { args: [expected] });
  });

  it('shows an updated version as soon as it is online', async () => {
    const file = join(game.folder, 'js/localization/en.js');
    writeFileSync(file, readFileSync(file, 'utf8').replace("start: 'Start game'", "start: 'Start update'"));
    // A normal reload: a forced one would bypass the service worker.
    await page.reload({ ignoreCache: false });
    assert.equal(await page.evaluate(() => document.querySelector('[data-action="start"]').textContent), 'Start update');
    await page.waitFor(async () => (await (await caches.match(new URL('js/localization/en.js', location.href))).text()).includes('Start update'));
  });

  it('plays completely offline once installed', async () => {
    await server.close();
    page.errors.length = 0;
    for (const path of ['', '?debug', 'index.html?debug']) {
      await page.goto(`${server.url}${path}`);
      assert.equal(await page.evaluate(() => document.querySelector('[data-action="start"]').textContent), 'Start update', path);
    }
    for (const action of ['how-to-play', 'about', 'settings']) {
      await page.click(`[data-action="${action}"]`);
      if (action === 'settings') await page.click('input[name="settings-language"][value="ar"]');
      await page.click('[data-screen]:not([hidden]) [data-action="back"]');
    }
    await page.click('[data-action="start"]');
    await page.settle();
    await page.evaluate('window.__apocalypse.engine.launch()');
    await page.waitFor('window.__apocalypse.engine.time > 0.5');
    const styled = await page.evaluate(() => [document.documentElement.dir, getComputedStyle(document.querySelector('.stat')).borderStyle]);
    assert.deepEqual(styled, ['rtl', 'solid']);
    assert.deepEqual(page.errors, []);
  });

  it('does not answer for files that are not part of the game', async () => {
    const outcome = await page.evaluate(() => fetch('some-other-file.txt').then((r) => r.status, () => 'network error'));
    assert.equal(outcome, 'network error');
  });
});
