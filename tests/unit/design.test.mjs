/** Static checks of the design tokens and the project rules. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const scripts = readdirSync(new URL('js/', root), { recursive: true }).filter((name) => name.endsWith('.js'));
const sheets = readdirSync(new URL('css/', root)).filter((name) => name.endsWith('.css'));

function tokens(theme) {
  const css = read('css/themes.css');
  const start = css.indexOf(`:root[data-theme='${theme}'] {`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('color contrast (WCAG AA, 4.5:1)', () => {
  for (const theme of ['dark', 'light']) {
    const t = tokens(theme);
    const backgrounds = ['bg-0', 'bg-1', 'surface-strong'];
    for (const color of ['text', 'text-muted', 'cyan', 'red', 'yellow', 'violet']) {
      it(`${theme}: ${color} is readable on every background`, () => {
        for (const background of backgrounds) {
          const ratio = contrast(t[color], t[background]);
          assert.ok(ratio >= 4.5, `${color} on ${background}: ${ratio.toFixed(2)}`);
        }
      });
    }

    it(`${theme}: text on the accent gradient is readable`, () => {
      const css = read('css/themes.css');
      const start = css.indexOf(`:root[data-theme='${theme}'] {`);
      const gradient = css.slice(start).match(/--accent-gradient:([^;]+);/)[1];
      for (const stop of gradient.match(/#[0-9a-f]{6}/gi)) {
        assert.ok(contrast(t['on-accent'], stop) >= 4.5, `on-accent on ${stop}`);
      }
    });
  }

  it('both themes define the same tokens', () => {
    assert.deepEqual(Object.keys(tokens('light')).sort(), Object.keys(tokens('dark')).sort());
  });
});

describe('project rules', () => {
  it('loads nothing from outside the project', () => {
    const files = ['index.html', ...sheets.map((name) => `css/${name}`), ...scripts.map((name) => `js/${name}`)];
    for (const file of files) {
      const urls = (read(file).match(/(?:src|href)=["']https?:|url\(["']?https?:|from ['"]https?:|@import|fetch\(/g) ?? []);
      assert.deepEqual(urls, [], file);
    }
  });

  it('imports only local modules', () => {
    for (const file of scripts) {
      for (const [, specifier] of read(`js/${file}`).matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
        assert.match(specifier, /^\.\.?\//, `${file} imports ${specifier}`);
      }
    }
  });

  it('has no package dependencies', () => {
    assert.ok(!readdirSync(root).some((name) => ['package.json', 'node_modules'].includes(name)));
  });

  it('drives all motion from one animation frame loop', () => {
    for (const file of scripts) {
      const code = read(`js/${file}`);
      assert.doesNotMatch(code, /\b(setInterval|setTimeout)\(/, file);
      if (file !== 'core/game-loop.js') assert.doesNotMatch(code, /requestAnimationFrame\(/, file);
    }
  });

  it('has no leftover TODOs and no empty modules', () => {
    for (const file of scripts) {
      const code = read(`js/${file}`);
      assert.doesNotMatch(code, /TODO|FIXME/, file);
      assert.ok(code.includes('export') || file === 'main.js', `${file} exports nothing`);
    }
  });

  it('keeps every module reachable from the entry point', () => {
    const seen = new Set();
    const visit = (url) => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      for (const [, specifier] of readFileSync(url, 'utf8').matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)) {
        visit(new URL(specifier, url));
      }
    };
    visit(new URL('js/main.js', root));
    const unused = scripts.filter((name) => !seen.has(new URL(`js/${name}`, root).href));
    assert.deepEqual(unused, []);
  });
});
