import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import ar from '../../js/localization/ar.js';
import en from '../../js/localization/en.js';
import fr from '../../js/localization/fr.js';
import { I18n } from '../../js/localization/i18n.js';

function flatten(node, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object') flatten(value, path, out);
    else out.set(path, value);
  }
  return out;
}

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const english = flatten(en);
const sourceRoot = new URL('../../', import.meta.url);

describe('translations', () => {
  for (const [code, dictionary] of Object.entries({ ar, fr })) {
    const flat = flatten(dictionary);

    it(`${code} has exactly the English keys`, () => {
      assert.deepEqual([...flat.keys()].sort(), [...english.keys()].sort());
    });

    it(`${code} keeps every placeholder and leaves nothing empty`, () => {
      for (const [key, value] of flat) {
        assert.ok(value.trim().length > 0, `${key} is empty`);
        assert.deepEqual(placeholders(value), placeholders(english.get(key)), key);
      }
    });
  }

  it('Arabic text is really Arabic', () => {
    const latinOnlyAllowed = new Set(['meta.direction', 'app.title', 'bricks.html.name', 'bricks.css.name', 'bricks.javascript.name', 'common.percent']);
    for (const [key, value] of flatten(ar)) {
      if (!latinOnlyAllowed.has(key)) assert.match(value, /[؀-ۿ]/, key);
    }
  });

  it('every key referenced by the markup exists', () => {
    const html = readFileSync(new URL('index.html', sourceRoot), 'utf8');
    const keys = [
      ...[...html.matchAll(/data-i18n="([^"]+)"/g)].map((match) => match[1]),
      ...[...html.matchAll(/data-i18n-attr="([^"]+)"/g)]
        .flatMap((match) => match[1].split(';').map((pair) => pair.split(':')[1])),
    ];
    assert.ok(keys.length > 50);
    for (const key of keys) assert.ok(english.has(key), `Missing key ${key}`);
  });

  it('markup has no hard-coded visible text', () => {
    const html = readFileSync(new URL('index.html', sourceRoot), 'utf8')
      .replace(/<script[\s\S]*?<\/script>/g, '')
      .replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
      .replace(/<div id="boot-notice"[\s\S]*?\n  <\/div>/, '')
      .replace(/<head>[\s\S]*?<\/head>/, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    const texts = [...html.matchAll(/>([^<>]+)</g)].map((match) => match[1].trim())
      .filter((text) => /\p{L}/u.test(text));
    assert.deepEqual(texts, []);
  });

  it('literal t() keys used by the scripts exist', () => {
    const files = readdirSync(new URL('js/', sourceRoot), { recursive: true }).filter((name) => name.endsWith('.js'));
    for (const file of files) {
      const code = readFileSync(new URL(`js/${file}`, sourceRoot), 'utf8');
      for (const match of code.matchAll(/\bt\(\s*'([\w.]+)'/g)) assert.ok(english.has(match[1]), `${file}: ${match[1]}`);
    }
  });
});

describe('I18n', () => {
  it('switches language, direction and fills placeholders', () => {
    const i18n = new I18n({ ar, fr, en });
    assert.equal(i18n.t('app.version', { version: '1' }), 'Version 1');
    i18n.setLanguage('ar');
    assert.equal(i18n.direction, 'rtl');
    assert.equal(i18n.t('common.back'), 'رجوع');
    i18n.setLanguage('fr');
    assert.equal(i18n.direction, 'ltr');
  });

  it('falls back to English for unknown languages', () => {
    const i18n = new I18n({ ar, fr, en });
    i18n.setLanguage('de');
    assert.equal(i18n.language, 'en');
  });

  it('formats numbers with Latin digits in every language', () => {
    const i18n = new I18n({ ar, fr, en });
    for (const code of ['ar', 'fr', 'en']) {
      i18n.setLanguage(code);
      assert.match(i18n.formatNumber(1234567), /^1\D?234\D?567$/);
    }
  });
});
