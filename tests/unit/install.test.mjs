/** Static checks for the launchers and the installable (PWA) files. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const filesIn = (folder) => readdirSync(new URL(`${folder}/`, root), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
  .map((entry) => `${entry.parentPath.slice(entry.parentPath.lastIndexOf(`/${folder}`) + 1).replace(/\/$/, '')}/${entry.name}`);

const manifest = JSON.parse(read('manifest.json'));

describe('installable app', () => {
  it('saves every file the game needs for offline play', () => {
    const listed = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const needed = ['./', 'manifest.json', ...['assets', 'css', 'js'].flatMap(filesIn)];
    assert.deepEqual([...listed].sort(), needed.sort(), 'update FILES in sw.js');
  });

  it('declares a standalone app with a name, start page and colors', () => {
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.name, 'WEB APOCALYPSE');
    assert.ok(manifest.short_name.length <= 12);
    assert.equal(manifest.start_url, './');
    assert.ok(manifest.background_color && manifest.theme_color);
  });

  it('ships PNG icons of the declared sizes', () => {
    const sizeOf = (path) => {
      const bytes = readFileSync(new URL(path, root));
      assert.equal(bytes.toString('ascii', 1, 4), 'PNG', path);
      return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
    };
    for (const icon of manifest.icons) assert.equal(sizeOf(icon.src), icon.sizes, icon.src);
    for (const size of ['192x192', '512x512']) {
      assert.ok(manifest.icons.some((icon) => icon.sizes === size && !icon.purpose), size);
    }
    assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
    assert.equal(sizeOf('assets/icons/apple-touch-icon.png'), '180x180');
  });

  it('is linked from the page', () => {
    const html = read('index.html');
    for (const path of ['manifest.json', 'assets/icons/apple-touch-icon.png']) {
      assert.ok(html.includes(`href="${path}"`) && existsSync(new URL(path, root)), path);
    }
    assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  });
});

describe('launchers', () => {
  it('start.command is an executable script with Unix line endings', () => {
    assert.ok(statSync(new URL('start.command', root)).mode & 0o111, 'run: chmod +x start.command');
    const script = read('start.command');
    assert.ok(script.startsWith('#!/bin/bash\n'));
    assert.ok(!script.includes('\r'));
    for (const server of ['tools/serve.py', 'tools/serve.rb']) assert.ok(script.includes(server), server);
  });

  it('local servers accept connections from this computer only', () => {
    assert.match(read('tools/serve.py'), /\('127\.0\.0\.1', port\)/);
    assert.match(read('tools/serve.rb'), /BindAddress: '127\.0\.0\.1'/);
    assert.match(read('tools/serve.ps1'), /http:\/\/localhost:\$port\//);
  });

  it('use the same waiting times in all three servers', () => {
    const waits = (file, pattern) => [...read(file).matchAll(pattern)].map((match) => Number(match[1]));
    const python = waits('tools/serve.py', /^(?:FIRST_WINDOW|CLOSED)_WAIT = (\d+)/gm);
    assert.equal(python.length, 2);
    assert.deepEqual(waits('tools/serve.rb', /^(?:FIRST_WINDOW|CLOSED)_WAIT = (\d+)/gm), python);
    assert.deepEqual(waits('tools/serve.ps1', /^\$(?:firstWindow|closed)Wait = (\d+)/gm), python);
  });

  it('start.bat uses Windows line endings and calls the server script', () => {
    const script = read('start.bat');
    assert.ok(script.split('\n').slice(0, -1).every((line) => line.endsWith('\r')));
    assert.match(script, /%~dp0tools\\serve\.ps1/);
  });

  it('serve.ps1 is plain ASCII, as Windows PowerShell 5.1 expects', () => {
    assert.match(read('tools/serve.ps1'), /^[\x00-\x7F]*$/);
  });
});
