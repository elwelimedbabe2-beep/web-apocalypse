/**
 * Zero-dependency browser test harness: a static file server plus a small
 * Chrome DevTools Protocol client built on Node's native WebSocket.
 * Set CHROME_PATH if Chrome is not in its default location.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

export async function startServer(root = PROJECT_ROOT) {
  const base = normalize(root);
  const server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = normalize(join(base, pathname === '/' ? 'index.html' : pathname));
    if (!file.startsWith(base.endsWith(sep) ? base : base + sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      response.writeHead(200, {
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      response.end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      // Keep-alive connections would otherwise keep the server reachable.
      server.closeAllConnections();
    }),
  };
}

class Connection {
  #socket;
  #nextId = 0;
  #pending = new Map();
  #sessions = new Map();

  static async open(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new Connection(socket);
  }

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) {
        const waiting = this.#pending.get(message.id);
        this.#pending.delete(message.id);
        if (message.error) waiting?.reject(new Error(`${waiting.method}: ${message.error.message}`));
        else waiting?.resolve(message.result);
        return;
      }
      this.#sessions.get(message.sessionId)?.(message.method, message.params);
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, method });
      this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  listen(sessionId, handler) {
    this.#sessions.set(sessionId, handler);
  }

  close() {
    this.#socket.close();
  }
}

const KEY_CODES = {
  Escape: { code: 'Escape', keyCode: 27 },
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  ' ': { code: 'Space', keyCode: 32, text: ' ' },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  a: { code: 'KeyA', keyCode: 65, text: 'a' },
  d: { code: 'KeyD', keyCode: 68, text: 'd' },
  e: { code: 'KeyE', keyCode: 69, text: 'e' },
  p: { code: 'KeyP', keyCode: 80, text: 'p' },
};

export class Page {
  #connection;
  #session;
  #loadWaiters = [];
  /** Console errors, uncaught exceptions and failed requests. */
  errors = [];
  warnings = [];

  constructor(connection, session) {
    this.#connection = connection;
    this.#session = session;
    connection.listen(session, (method, params) => this.#onEvent(method, params));
  }

  #onEvent(method, params) {
    if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails;
      this.errors.push(details.exception?.description ?? details.text);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      const text = params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
      (params.type === 'error' ? this.errors : this.warnings).push(text);
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      this.errors.push(`${params.entry.text} ${params.entry.url ?? ''}`);
    } else if (method === 'Page.loadEventFired') {
      for (const resolve of this.#loadWaiters.splice(0)) resolve();
    }
  }

  send(method, params) {
    return this.#connection.send(method, params, this.#session);
  }

  async init() {
    await Promise.all([
      this.send('Page.enable'),
      this.send('Runtime.enable'),
      this.send('Log.enable'),
    ]);
  }

  #loaded() {
    return new Promise((resolve) => this.#loadWaiters.push(resolve));
  }

  /** Navigates and waits until the app reports that it has booted. */
  async goto(url, { waitForApp = true } = {}) {
    await this.send('Page.bringToFront');
    const loaded = this.#loaded();
    await this.send('Page.navigate', { url });
    await loaded;
    if (waitForApp) await this.waitFor('document.documentElement.dataset.ready === "true"');
  }

  async reload({ waitForApp = true, ignoreCache = true } = {}) {
    const loaded = this.#loaded();
    await this.send('Page.reload', { ignoreCache });
    await loaded;
    if (waitForApp) await this.waitFor('document.documentElement.dataset.ready === "true"');
  }

  /** Evaluates an expression, or a function with JSON arguments, in the page. */
  async evaluate(source, ...args) {
    const expression = typeof source === 'function'
      ? `(${source})(...${JSON.stringify(args)})`
      : source;
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
  }

  async waitFor(source, { timeout = 6000, args = [] } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const value = await this.evaluate(source, ...args);
      if (value) return value;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for ${source}\nPage errors: ${this.errors.join('\n')}`);
      }
      await sleep(30);
    }
  }

  async setViewport(width, height, { mobile = false, scale = 1 } = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: scale, mobile,
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }

  async emulateMedia(features) {
    await this.send('Emulation.setEmulatedMedia', {
      features: Object.entries(features).map(([name, value]) => ({ name, value })),
    });
  }

  /** Overrides navigator.languages for the following navigations. */
  async setLanguages(languages) {
    await this.addInitScript(`
      Object.defineProperty(Navigator.prototype, 'languages', { get: () => ${JSON.stringify(languages)}, configurable: true });
      Object.defineProperty(Navigator.prototype, 'language', { get: () => ${JSON.stringify(languages[0])}, configurable: true });
    `);
  }

  async addInitScript(source) {
    const { identifier } = await this.send('Page.addScriptToEvaluateOnNewDocument', { source });
    return identifier;
  }

  /** Center of a visible element, scrolled into view first. */
  async locate(selector) {
    const point = await this.evaluate((query) => {
      const element = [...document.querySelectorAll(query)].find((node) => node.getClientRects().length);
      if (!element) return null;
      element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, reachable: hit === element || element.contains(hit) || hit?.closest('label')?.contains(element) === true };
    }, selector);
    if (!point) throw new Error(`No visible element matches ${selector}`);
    return point;
  }

  /** Real mouse click; fails if another element covers the target. */
  async click(selector) {
    // Entry animations move elements; wait until the target stops moving.
    let point = await this.locate(selector);
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await sleep(40);
      const next = await this.locate(selector);
      const steady = Math.abs(next.x - point.x) < 0.5 && Math.abs(next.y - point.y) < 0.5;
      point = next;
      if (steady && point.reachable) break;
    }
    if (!point.reachable) throw new Error(`Element is covered: ${selector}`);
    await this.clickAt(point.x, point.y);
  }

  async mouseMove(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }

  async clickAt(x, y) {
    await this.mouseMove(x, y);
    const base = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...base });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...base });
  }

  async touch(type, x, y) {
    const touchPoints = type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }];
    await this.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async keyDown(key) {
    const info = KEY_CODES[key];
    await this.send('Input.dispatchKeyEvent', {
      type: info.text ? 'keyDown' : 'rawKeyDown',
      key,
      code: info.code,
      windowsVirtualKeyCode: info.keyCode,
      text: info.text,
    });
  }

  async keyUp(key) {
    const info = KEY_CODES[key];
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp', key, code: info.code, windowsVirtualKeyCode: info.keyCode,
    });
  }

  async press(key) {
    await this.keyDown(key);
    await this.keyUp(key);
  }

  /** Waits until every finite CSS animation and transition has finished. */
  async settle() {
    // Background tabs do not advance animations, so this page must be in front.
    await this.send('Page.bringToFront');
    await this.evaluate(() => Promise.race([
      new Promise((resolve) => setTimeout(resolve, 2500)),
      Promise.allSettled(document.getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity && animation.playState === 'running')
        .map((animation) => animation.finished)),
    ]));
  }

  async screenshot(file) {
    await this.settle();
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(data, 'base64'));
  }
}

export function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function launchBrowser() {
  const executable = CHROME_CANDIDATES.find((path) => existsSync(path));
  if (!executable) throw new Error('Chrome not found. Set CHROME_PATH.');
  const profile = await mkdtemp(join(tmpdir(), 'web-apocalypse-chrome-'));
  const child = spawn(executable, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--mute-audio',
    '--hide-scrollbars',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 20000);
    child.stderr.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.once('exit', () => reject(new Error(`Chrome exited early\n${output}`)));
  });

  const connection = await Connection.open(endpoint);

  return {
    /**
     * Each page gets its own browser context, so storage never leaks between
     * tests. `isolated: false` uses the normal profile, as installing needs.
     */
    async newPage({ isolated = true } = {}) {
      const { browserContextId } = isolated ? await connection.send('Target.createBrowserContext') : {};
      const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true });
      const page = new Page(connection, sessionId);
      await page.init();
      page.close = () => (isolated
        ? connection.send('Target.disposeBrowserContext', { browserContextId })
        : connection.send('Target.closeTarget', { targetId }));
      return page;
    },
    /** Ends the browser abruptly, as a crash would. */
    async kill() {
      await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGKILL'); });
      connection.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
    async close() {
      await connection.send('Browser.close').catch(() => {});
      connection.close();
      if (child.exitCode === null) {
        await new Promise((resolve) => {
          const timer = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000);
          child.once('exit', () => { clearTimeout(timer); resolve(); });
        });
      }
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}
