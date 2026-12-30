import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readModelFacts } from '../src/server/llama/gguf.js';
import { defaultContext, findModels, markUsed } from '../src/server/llama/models.js';
import { deleteFiles } from '../src/server/modelList.js';
import { must } from '../src/shared/must.js';
import { contextFor, type Settings } from '../src/shared/types.js';

const text = (s: string) => {
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(s.length));
  return Buffer.concat([length, Buffer.from(s)]);
};
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};

function gguf(context: number): Buffer {
  const header = Buffer.alloc(24);
  header.write('GGUF');
  header.writeBigUInt64LE(3n, 16);
  return Buffer.concat([
    header,
    text('general.name'), u32(8), text('demo'),
    text('demo.context_length'), u32(4), u32(context),
    text('demo.nextn_predict_layers'), u32(4), u32(1),
  ]);
}

test('reads the facts of a model once while the file stays the same', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'facts-'));
  const file = path.join(dir, 'demo.gguf');
  try {
    await writeFile(file, gguf(49152));
    const first = await readModelFacts(file);
    assert.equal(first.trainedContext, 49152);
    assert.equal(await readModelFacts(file), first);
    await writeFile(file, gguf(65536));
    assert.equal((await readModelFacts(file)).trainedContext, 65536);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('finds models, joins split files and pairs the vision file', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'models-'));
  await mkdir(path.join(dir, 'small'));
  await writeFile(path.join(dir, 'small/small.gguf'), gguf(49152));
  await writeFile(path.join(dir, 'small/mmproj-small.gguf'), 'x');
  await writeFile(path.join(dir, 'big-00001-of-00002.gguf'), gguf(1048576));
  await writeFile(path.join(dir, 'big-00002-of-00002.gguf'), Buffer.alloc(5000));
  const models = await findModels(8, [dir]);
  assert.deepEqual(models.map((m) => m.id), ['small', 'big']);
  assert.equal(path.basename(models[0]?.vision ?? ''), 'mmproj-small.gguf');
  assert.equal(models[0]?.maxContext, 49152);
  assert.equal(models[1]?.maxContext, 262144);
  assert.equal(models[1]?.vision, undefined);
  assert.equal(models[1]?.predictsAhead, true);
  assert.ok((models[1]?.sizeGb ?? 0) * 1024 ** 3 > 5000);
  await rm(dir, { recursive: true });
});

test('leaves out damaged, unfinished and incomplete models without failing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'models-'));
  await writeFile(path.join(dir, 'good.gguf'), gguf(65536));
  await writeFile(path.join(dir, 'empty.gguf'), '');
  await writeFile(path.join(dir, 'webpage.gguf'), '<html>Sign in to download</html>');
  await writeFile(path.join(dir, 'half-00001-of-00002.gguf'), gguf(65536));
  assert.deepEqual((await findModels(8, [dir, path.join(dir, 'missing')])).map((m) => m.id), ['good']);
  await rm(dir, { recursive: true });
});

test('deletes only the files of the chosen model', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'models-'));
  await mkdir(path.join(dir, 'small'));
  await writeFile(path.join(dir, 'small/small.gguf'), gguf(49152));
  await writeFile(path.join(dir, 'small/mmproj-small.gguf'), 'x');
  await writeFile(path.join(dir, 'big-00001-of-00002.gguf'), gguf(65536));
  await writeFile(path.join(dir, 'big-00002-of-00002.gguf'), 'x');
  await writeFile(path.join(dir, 'other.gguf'), gguf(65536));
  for (const id of ['small', 'big']) {
    const { parts, vision } = must((await findModels(8, [dir])).find((m) => m.id === id), 'model');
    await deleteFiles(vision ? [...parts, vision] : parts);
  }
  assert.deepEqual(await readdir(dir), ['other.gguf']);
  await rm(dir, { recursive: true });
});

test('keeps recently used models in order, without doubles', () => {
  let recent = markUsed([], 'a');
  recent = markUsed(recent, 'b');
  recent = markUsed(recent, 'a');
  assert.deepEqual(recent.map((m) => m.id), ['a', 'b']);
});

test('agents get at least 64K on a graphics card, because they forget what they have read with less', () => {
  const model = { id: 'Small-9B', defaultContext: 32768, maxContext: 262144 };
  const settings = { contexts: {}, computer: { gpuGb: 8 } } as unknown as Settings;
  assert.deepEqual([contextFor(model, settings), contextFor(model, settings, true)], [32768, 65536]);
  // More stays more, the model may not allow it, the user may have chosen, and a processor alone reads too slowly.
  assert.equal(contextFor({ ...model, defaultContext: 98304 }, settings, true), 98304);
  assert.equal(contextFor({ ...model, maxContext: 40960 }, settings, true), 40960);
  assert.equal(contextFor(model, { ...settings, contexts: { 'Small-9B': 32768 } }, true), 32768);
  assert.equal(contextFor(model, { contexts: {}, computer: { gpuGb: 0 } } as unknown as Settings, true), 32768);
});

test('the default context is the largest that keeps a model fully on the graphics card', () => {
  const llama = { id: 'Llama-3.2-3B', sizeGb: 2.46, fitsGpu: true, maxContext: 131072, bytesPerToken: 60_928 };
  // Measured on an RTX 3070: quick with 32K, and three times slower with 64K.
  assert.equal(defaultContext(llama, 8), 32768); // more would fill the graphics card above 75 percent
  assert.equal(defaultContext({ id: 'Qwen3.5-4B', sizeGb: 2.55, fitsGpu: true, maxContext: 262144, bytesPerToken: 17_408 }, 8), 65536);
  assert.equal(defaultContext({ id: 'Qwen4-35B-A3B', sizeGb: 29.8, fitsGpu: false, maxContext: 262144 }, 8), 114688); // as fast as 64K, because the conversation is stored in less space
  assert.equal(defaultContext({ id: 'Other-MoE', sizeGb: 29.8, fitsGpu: false, maxContext: 262144 }, 8), 65536); // more would take room from the model itself
  assert.equal(defaultContext(llama, 0), 32768);
  assert.equal(defaultContext({ ...llama, sizeGb: 5.9 }, 8), 32768);
});
