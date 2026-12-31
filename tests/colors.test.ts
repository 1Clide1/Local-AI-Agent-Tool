import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TRAILS, keepVisible } from '../src/client/trails.js';

const css = readFileSync('public/styles.css', 'utf8');

/** The colors of a theme. Later blocks and more exact selectors replace earlier ones, as in a browser. */
function colors(...selectors: string[]): Record<string, string> {
  const found: Record<string, string> = {};
  for (const selector of selectors) {
    for (const [, name = '', block = ''] of css.matchAll(/^([^\n{}]+?) \{([^}]*)\}/gm)) {
      if (name.trim() !== selector) continue;
      for (const [, key = '', value = ''] of block.matchAll(/--([\w-]+): (#[0-9a-f]{6})\b/gi)) found[key] = value;
    }
  }
  return found;
}

const light = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The contrast as the accessibility guidelines (WCAG) define it. Ordinary text needs at least 4.5. */
const contrast = (a: string, b: string) => {
  const [high = 0, low = 0] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const SCHEMES = ['blush', 'tide', 'grove', 'ember', 'pink'] as const;
const THEMES: Record<string, Record<string, string>> = {
  dark: colors(':root'),
  light: colors(':root', "[data-theme='light']"),
  terminal: colors(':root', '.terminal'),
  'light terminal': colors(':root', "[data-theme='light']", '.terminal'),
  ...Object.fromEntries(SCHEMES.flatMap((scheme) => [
    [scheme, colors(':root', '.y2k', `[data-scheme='${scheme}']`, `:root[data-scheme='${scheme}']`)],
    [`${scheme} light`, colors(':root', "[data-theme='light']", '.y2k', `[data-scheme='${scheme}']`, `[data-scheme='${scheme}'][data-theme='light']`, `:root[data-scheme='${scheme}']`, `:root[data-scheme='${scheme}'][data-theme='light']`)],
    [`${scheme} terminal`, colors(':root', '.terminal', `[data-scheme='${scheme}']`, `:root[data-scheme='${scheme}']`)],
  ])),
};

test('a colour scheme keeps its own hex colours on the Y2K look, in dark and light', () => {
  assert.equal(THEMES.blush?.bg, '#2a1c22');
  assert.equal(THEMES['blush light']?.bg, '#fcf5ee');
  assert.equal(THEMES.tide?.accent, '#83d7ea');
  assert.equal(THEMES['tide light']?.bg, '#f0efe0');
  assert.equal(THEMES['blush terminal']?.bg, '#2a1c22');
  assert.equal(THEMES['pink terminal']?.accent, '#ff7eb3');
});

test('every text can be read in every theme', () => {
  const tooWeak: string[] = [];
  for (const [theme, c] of Object.entries(THEMES)) {
    const check = (text: string, ground: string) => {
      const value = contrast(c[text] ?? '', c[ground] ?? '');
      if (!(value >= 4.5)) tooWeak.push(`${theme}: ${text} on ${ground} has ${value.toFixed(2)}`);
    };
    for (const ground of ['bg', 'side', 'raised']) for (const text of ['text', 'muted', 'accent', 'good', 'bad', 'warm']) check(text, ground);
    check('on-accent', 'accent');
  }
  assert.deepEqual(tooWeak, []);
});

test('selected text has the colours of the scheme, also on a message in the accent colour', () => {
  assert.match(css, /^::selection \{ background: var\(--accent\); color: var\(--on-accent\);/m);
  assert.match(css, /\.msg\.user \.bubble \*::selection \{ background: var\(--on-accent\); color: var\(--accent\); \}/);
});

test('the trail ends when the mouse rests, so that nothing is drawn any more', () => {
  for (const { lifeMs } of Object.values(TRAILS)) {
    const spots = [{ x: 0, y: 0, at: 0, chance: 0 }, { x: 5, y: 5, at: 100, chance: 1 }];
    assert.equal(keepVisible(spots, [], lifeMs, lifeMs), true);
    assert.equal(keepVisible(spots, [{ x: 1, y: 1, at: 0 }], lifeMs + 200, lifeMs), false);
    assert.equal(spots.length, 0);
    assert.ok(lifeMs < 1000);
  }
});
