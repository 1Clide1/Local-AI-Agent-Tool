import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { filesNow } from '../src/server/agents/filesNow.js';

test('the second look sees how files are now, but no secrets, no pictures and no endless texts', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'now-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, 'math.js'), 'function sumOf() {}');
  await writeFile(path.join(dir, '.env'), 'KEY=hunter22');
  await writeFile(path.join(dir, 'cat.png'), Buffer.from([1, 0, 2]));
  await writeFile(path.join(dir, 'long.txt'), 'x'.repeat(50_000));
  const text = await filesNow(dir, ['math.js', '.env', 'cat.png', 'long.txt', 'gone.js']);
  assert.match(text, /function sumOf/);
  assert.doesNotMatch(text, /hunter22/);
  assert.match(text, /cat\.png: \(no text, 3 bytes\)[\s\S]*\[shortened\][\s\S]*gone\.js: \(is not there any more\)/);
  assert.ok(text.length < 3_000);
  assert.equal(await filesNow(dir, []), '');
});
