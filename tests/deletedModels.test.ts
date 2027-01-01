import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import * as fc from 'fast-check';

// The folder is read when the modules load, so it has to be known before.
const dir = mkdtempSync(path.join(os.tmpdir(), 'deleted-models-'));
process.env.MODELS_DIR = dir;
const { findModels } = await import('../src/server/llama/models.js');
const { storedModels } = await import('../src/server/modelList.js');
const { locate } = await import('../src/server/media/mediaModels.js');
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** The smallest file that counts as a model. */
const gguf = Buffer.alloc(24);
gguf.write('GGUF');

const NAMES = ['one', 'two', 'split', 'sees'] as const;
const filesOf = (name: (typeof NAMES)[number]): string[] =>
  (name === 'split' ? ['split-00001-of-00002.gguf', 'split-00002-of-00002.gguf'] : name === 'sees' ? ['sees.gguf', 'mmproj-sees.gguf'] : [`${name}.gguf`]).map((file) => path.join(dir, name, file));
const download = (name: (typeof NAMES)[number]) => {
  mkdirSync(path.join(dir, name), { recursive: true });
  for (const file of filesOf(name)) writeFileSync(file, gguf);
};

test('a chat model is listed exactly while its files are there, whatever is deleted or downloaded again', async () => {
  const step = fc.record({ name: fc.constantFrom(...NAMES), action: fc.constantFrom('download', 'delete folder', 'delete one file') });
  await fc.assert(fc.property(fc.array(step, { maxLength: 8 }), async (steps) => {
    const there = new Set<string>();
    for (const name of NAMES) rmSync(path.join(dir, name), { recursive: true, force: true });
    for (const { name, action } of steps) {
      if (action === 'download') {
        download(name);
        there.add(name);
      } else {
        // The first file of a model is the one that it cannot do without.
        rmSync(action === 'delete folder' ? path.join(dir, name) : filesOf(name)[0] ?? '', { recursive: true, force: true });
        there.delete(name);
      }
      const found = await findModels(8, [dir]);
      assert.deepEqual(found.map(({ id }) => id).toSorted(), [...there].toSorted());
      assert.deepEqual(storedModels(found).filter(({ kind }) => kind === 'chat').map(({ name: listed }) => listed).toSorted(), [...there].toSorted());
    }
  }), { numRuns: 40 });
});

test('an added picture model disappears with its file, and comes back with it', () => {
  const media = path.join(dir, 'media');
  mkdirSync(media, { recursive: true });
  const file = 'only-in-this-test.gguf';
  writeFileSync(path.join(media, 'added-models.json'), JSON.stringify([{ id: 'hub:test/only', name: 'Only here', recipe: 'sdxl', file, repo: 'test/only' }]));
  const isListed = () => storedModels([]).some(({ id }) => id === 'media:hub:test/only');
  assert.equal(isListed(), false);
  writeFileSync(path.join(media, file), 'x');
  assert.equal(isListed(), true);
  rmSync(path.join(media, file));
  assert.equal(isListed(), false);
});

test('what is left of a picture model is not shown as a model that works', (t) => {
  const main = 'z-image-turbo-Q6_K.gguf';
  const parts = [main, 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf', 'ae.safetensors'];
  // Models that the user moved to other folders are found as well.
  if (parts.some((file) => !locate(file).startsWith(dir))) {
    t.skip('this computer has the model in another folder');
    return;
  }
  mkdirSync(path.join(dir, 'media'), { recursive: true });
  for (const file of parts) writeFileSync(locate(file), 'x');
  const listed = () => storedModels([]).find(({ id }) => id === 'media:image');
  assert.equal(listed()?.name, 'Z-Image Turbo');
  rmSync(locate(main));
  assert.match(listed()?.name ?? '', /^Leftover files of/);
  assert.equal(listed()?.files.length, 2);
  for (const file of parts) rmSync(locate(file), { force: true });
  assert.equal(listed(), undefined);
});
