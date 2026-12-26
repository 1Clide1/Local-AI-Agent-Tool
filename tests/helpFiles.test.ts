import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { bestFirst, filesInText, withoutPaths } from '../src/server/media/helpFiles.js';

test('takes the pictures that fit the words, then the newest', () => {
  const files = [{ path: '/a/old beach.jpg', changedAt: 1 }, { path: '/a/new.jpg', changedAt: 9 }, { path: '/a/middle.jpg', changedAt: 5 }];
  assert.deepEqual(bestFirst(files, 'a dog at the beach').map((f) => path.basename(f)), ['old beach.jpg', 'new.jpg', 'middle.jpg']);
});

test('finds photos and videos in a folder that the message names, and nothing else', async () => {
  const folder = await mkdtemp(path.resolve('help-test-'));
  try {
    for (const [i, name] of ['one.jpg', 'two.png', 'clip.mp4', 'three.webp', 'four.jpg', 'notes.txt'].entries()) {
      await writeFile(path.join(folder, name), 'x');
      await utimes(path.join(folder, name), i + 1, i + 1);
    }
    const found = await filesInText(`Make a poster with the photos in "${folder}"`);
    assert.deepEqual(found?.files.map((f) => path.basename(f)), ['four.jpg', 'three.webp', 'clip.mp4', 'two.png']);
    assert.equal((await filesInText(`Use "${path.join(folder, 'one.jpg')}"`))?.files.length, 1);
    assert.equal(await filesInText(`Use "${path.join(folder, 'notes.txt')}"`), undefined);
    assert.equal(await filesInText('a red cabin in the snow'), undefined);
    assert.equal(withoutPaths(`a poster like "${folder}" in blue`), 'a poster like in blue');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
