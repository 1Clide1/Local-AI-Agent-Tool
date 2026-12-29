import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { deviceName } from '../src/client/device.js';
import { VERSION } from '../src/server/config.js';
import { compareVersions, newsSince } from '../src/shared/news.js';

const LOG = '# Changelog\n\nIntro\n\n## 1.10.0 - later\n\n- ten\n\n## 1.2.0 - now\n\n- two\n\n## 1.1.0 - before\n\n- one\n\n## 1.0.0 - first\n\n- zero\n';

test('versions are compared as numbers', () => {
  assert.ok(compareVersions('1.10.0', '1.2.0') > 0);
  assert.ok(compareVersions('1.2.0', '1.2.1') < 0);
  assert.equal(compareVersions('1.2.0', '1.2.0'), 0);
  assert.ok(compareVersions('', '0.0.1') < 0);
});

test('after an update, the news are everything since the version used last', () => {
  assert.equal(newsSince(LOG, '1.0.0', '1.2.0').match(/^- \w+/gm)?.join(), '- two,- one');
  assert.equal(newsSince(LOG, '1.2.0', '1.10.0').match(/^- \w+/gm)?.join(), '- ten');
  assert.equal(newsSince(LOG, '', '1.2.0').match(/^- \w+/gm)?.join(), '- two');
  assert.equal(newsSince(LOG, '1.2.0', '1.2.0'), '');
});

test('the changelog has a part about the present version', async () => {
  // A version that only repairs something has nothing new.
  const news = newsSince(await readFile('CHANGELOG.md', 'utf8'), '', VERSION);
  assert.ok(news.startsWith(`## ${VERSION} `), news.slice(0, 40));
  assert.match(news, /### (?:New|Changed|Fixed)\n- /);
});

test('knows phones by their own names', () => {
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1', 5), 'iPhone');
  assert.equal(deviceName('Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36', 5), 'Android phone');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.4 Safari/605.1.15', 5), 'iPad');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.4 Safari/605.1.15', 0), undefined);
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36', 10), undefined);
});
