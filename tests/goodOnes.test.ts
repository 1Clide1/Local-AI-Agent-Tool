import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { madeAgain } from '../src/server/media/again.js';
import { likedBefore, rememberCorrection, rememberGood } from '../src/server/media/goodOnes.js';

test('learns from pictures and videos that the user likes, and only for similar wishes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'good-'));
  const file = path.join(dir, 'good.json');
  try {
    const walk = { kind: 'video' as const, name: 'a.webm', wish: 'A fox walks through a swamp', prompt: 'One foot follows the other in a steady rhythm.' };
    rememberGood(walk, true, file);
    assert.match(likedBefore('video', 'a robot is walking on a mountain', file), /steady rhythm/);
    assert.equal(likedBefore('image', 'a robot is walking on a mountain', file), '');
    assert.equal(likedBefore('video', 'waves at the beach', file), '');
    // Nothing that needs a warning finds its way into other pictures.
    rememberGood({ ...walk, name: 'b.webm', prompt: 'a nude person walks' }, true, file);
    assert.doesNotMatch(likedBefore('video', 'a robot is walking', file), /nude/);
    rememberGood(walk, false, file);
    assert.equal(likedBefore('video', 'a robot is walking', file), '');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a correction makes the same wish again with the same photos, and is remembered', async () => {
  const photo = { name: 'a.png', path: 'a.png', size: 1 };
  const chat = (isGood?: boolean): Parameters<typeof madeAgain>[0] => [
    { role: 'user', parts: [{ type: 'text', text: 'two foxes high five' }], attachments: [photo] },
    { role: 'assistant', parts: [{ type: 'media', kind: 'video', name: 'v.webm', prompt: 'p', ...(isGood === undefined ? {} : { isGood }) }] },
  ];
  const again = madeAgain(chat(false), 'their hands have to touch');
  assert.match(again?.wish ?? '', /two foxes high five.*their hands have to touch/);
  assert.deepEqual([again?.kind, again?.attachments], ['video', [photo]]);
  // Only after "not quite".
  assert.deepEqual([madeAgain(chat(), 'x'), madeAgain(chat(true), 'x'), madeAgain([], 'x')], [undefined, undefined, undefined]);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'good-'));
  try {
    const file = path.join(dir, 'good.json');
    rememberCorrection({ kind: 'video', name: 'v.webm', wish: 'two foxes high five', prompt: 'p', correction: 'their hands have to touch' }, file);
    assert.match(likedBefore('video', 'a high five of two robots', file), /Avoid the same mistakes[\s\S]*their hands have to touch/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
