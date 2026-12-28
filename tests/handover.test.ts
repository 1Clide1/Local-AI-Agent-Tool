import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isCodingSession, missingFor, savePicture } from '../src/server/agents/handover.js';

const EXPLANATION = 'I built a small web app. '.repeat(20);

test('only larger work needs a README and an explanation', () => {
  assert.equal(isCodingSession(['src/a.ts', 'src/b.ts', 'public/index.html']), true);
  assert.equal(isCodingSession(['src/a.ts', 'notes.md', 'types.d.ts', 'data.json']), false);
});

test('a README has to be true and show the app', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'handover-'));
  try {
    assert.equal((await missingFor(dir, undefined, undefined)).length, 2);
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ scripts: { build: 'tsc', start: 'node .' } }));
    const about = 'This app shows prices. '.repeat(30);
    await writeFile(path.join(dir, 'README.md'), `${about} npm run build, npm run deploy`);
    const missing = (await missingFor(dir, EXPLANATION, 'docs/screenshot.jpg')).join('\n');
    for (const part of [/npm run deploy/, /npm start/, /!\[Screenshot\]\(docs\/screenshot\.jpg\)/]) assert.match(missing, part);
    assert.doesNotMatch(missing, /explanation/);
    await writeFile(path.join(dir, 'README.md'), `${about} ![Screenshot](docs/screenshot.jpg) npm run build, npm start`);
    assert.deepEqual(await missingFor(dir, EXPLANATION, 'docs/screenshot.jpg'), []);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('a picture of the user is never replaced', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'handover-'));
  try {
    await mkdir(path.join(dir, 'docs'));
    await writeFile(path.join(dir, 'docs/screenshot.jpg'), 'mine');
    const name = await savePicture(dir, Buffer.from('one'));
    assert.equal(name, 'docs/screenshot-2.jpg');
    assert.equal(await savePicture(dir, Buffer.from('two'), name), name);
    assert.deepEqual([await readFile(path.join(dir, 'docs/screenshot.jpg'), 'utf8'), await readFile(path.join(dir, name), 'utf8')], ['mine', 'two']);
  } finally {
    await rm(dir, { recursive: true });
  }
});
