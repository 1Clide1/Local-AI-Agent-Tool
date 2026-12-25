import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { checkRepo, parseFiles, parseModels, partsOf, preferredFirst, type HubFile } from '../src/server/hub/huggingFace.js';
import { ModelDownloads } from '../src/server/hub/modelDownloads.js';

const oid = 'a'.repeat(64);
const revision = 'b'.repeat(40);
const entry = (name: string) => ({ path: name, size: 1, lfs: { oid } });

test('only lists plain model files that can be verified', () => {
  const listing = [entry('a-Q4.gguf'), entry('Q8/b.gguf'), entry('../evil.gguf'), entry('run.bin'), { path: 'no-sum.gguf', size: 1 }];
  assert.deepEqual(parseFiles('o/r', revision, listing).map((f) => f.path), ['a-Q4.gguf', 'Q8/b.gguf']);
  assert.throws(() => checkRepo('../x'));
  assert.throws(() => checkRepo('owner/..'));
  assert.equal(checkRepo('unsloth/Qwen3-4B-GGUF'), 'unsloth/Qwen3-4B-GGUF');
});

test('puts models by Unsloth first', () => {
  const ids = ['a/x', 'unsloth/x', 'unslothfan/x', 'unsloth/y'].map((id) => ({ id }));
  assert.deepEqual(preferredFirst(ids).map((r) => r.id), ['unsloth/x', 'unsloth/y', 'a/x', 'unslothfan/x']);
});

test('gets every part of a split model, or none', () => {
  const files = parseFiles('o/r', revision, [entry('m-00001-of-00002.gguf'), entry('m-00002-of-00002.gguf'), entry('n-00001-of-00002.gguf'), entry('s.gguf')]);
  assert.equal(partsOf(files, 'm-00001-of-00002.gguf').length, 2);
  assert.equal(partsOf(files, 'n-00001-of-00002.gguf').length, 0);
  assert.equal(partsOf(files, 's.gguf').length, 1);
  assert.equal(partsOf(files, 'missing.gguf').length, 0);
});

test('keeps a verified download and removes damaged or cancelled ones', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hub-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const data = Buffer.from('model data');
  const file = (name: string, sha256 = createHash('sha256').update(data).digest('hex')): HubFile => ({ path: `Q4/${name}`, url: name, bytes: data.length, sha256 });
  const downloads = new ModelDownloads(async (url) =>
    url === 'slow.gguf' ? new Readable({ read: () => undefined }) : Readable.from([data.subarray(0, 4), data.subarray(4)]),
  );

  await downloads.start('good', [file('good.gguf')], dir);
  assert.equal(downloads.status?.state, 'done');
  assert.equal(await readFile(path.join(dir, 'good.gguf'), 'utf8'), 'model data');

  await downloads.start('bad', [file('bad.gguf', oid)], dir);
  assert.match(downloads.status?.error ?? '', /damaged/);

  const slow = downloads.start('slow', [file('slow.gguf')], dir);
  await assert.rejects(downloads.start('second', [file('x.gguf')], dir), /still being downloaded/);
  setTimeout(() => downloads.cancel(), 20);
  await slow;
  assert.equal(downloads.status?.state, 'cancelled');
  assert.deepEqual(await readdir(dir), ['good.gguf']);
});

test('an interrupted download goes on where it stopped', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'resume-'));
  try {
    const data = Buffer.from('0123456789');
    const starts: number[] = [];
    /** Breaks after 4 more bytes each time. */
    const broken = async (_url: string, _signal: AbortSignal, from: number) => {
      starts.push(from);
      return Readable.from((async function* () {
        yield data.subarray(from, from + 4);
        if (from + 4 < data.length) throw new Error('connection lost');
      })());
    };
    const file = { path: 'm.gguf', url: 'm', bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
    const downloads = new ModelDownloads(broken, [1]);
    await downloads.start('resumed', [file], dir);
    assert.deepEqual([downloads.status?.state, downloads.status?.receivedBytes, starts], ['done', 10, [0, 4, 8]]);
    assert.equal(await readFile(path.join(dir, 'm.gguf'), 'utf8'), '0123456789');

    const dead = new ModelDownloads(async () => { throw new Error('no connection'); }, [1, 1]);
    await dead.start('dead', [{ ...file, path: 'dead.gguf' }], dir);
    assert.match(dead.status?.error ?? '', /no connection/);
    assert.deepEqual(await readdir(dir), ['m.gguf'], 'nothing unfinished stays');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('only offers models that this app can run as a chat with tools', () => {
  const good = { id: 'o/m', sha: revision, gated: false, pipeline_tag: 'text-generation', tags: ['math', 'base_model:quantized:x/M', 'license:mit'], gguf: { total: 2e9, architecture: 'qwen35', context_length: 262144, chat_template: '{% if tools %}' } };
  const [model] = parseModels([good]);
  assert.deepEqual([model?.isUsable, model?.original, model?.license, model?.topics], [true, 'x/M', 'mit', ['math']]);
  const bad = [
    { ...good, gated: 'manual' },
    { ...good, pipeline_tag: 'automatic-speech-recognition' },
    { ...good, gguf: { ...good.gguf, architecture: 'clip' } },
    { ...good, gguf: { ...good.gguf, context_length: 8192 } },
    { ...good, gguf: { ...good.gguf, chat_template: 'no such thing' } },
    { ...good, gguf: null },
  ];
  assert.deepEqual(parseModels(bad).map((m) => m.isUsable), bad.map(() => false));
});
