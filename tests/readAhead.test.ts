import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { hostWeightsIn, knownHostWeights, mustStayLight, rememberHostWeights, shouldPin } from '../src/server/llama/hostWeights.js';
import { readAhead } from '../src/server/llama/readAhead.js';

test('reads files in order and stops at the limit or when the model stops', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ahead-'));
  try {
    const files = await Promise.all(['a', 'b'].map(async (name) => {
      await writeFile(path.join(dir, name), Buffer.alloc(1000));
      return path.join(dir, name);
    }));
    assert.equal(await readAhead(files, 1e9, new AbortController().signal), 2000);
    assert.equal(await readAhead(files, 500, new AbortController().signal), 1000);
    await assert.rejects(readAhead(files, 1e9, AbortSignal.abort()));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('locks the model in RAM if enough stays free for other programs', () => {
  assert.equal(hostWeightsIn('margin - 72, at most the 17501 MiB of host weights)')?.toFixed(1), '17.1');
  assert.equal(hostWeightsIn('loading'), undefined);
  assert.deepEqual([{ host: 17.1, free: 21 }, { host: 17.1, free: 20 }, { host: undefined, free: 64 }].map(({ host, free }) => shouldPin(host, free)), [true, false, false]);
});

test('remembers the size of every model', async () => {
  const file = path.join(os.tmpdir(), `weights-${process.pid}.json`);
  rememberHostWeights('a', 17.1, file);
  rememberHostWeights('b', 9, file);
  assert.deepEqual([knownHostWeights('a', file), knownHostWeights('b', file), knownHostWeights('c', file)], [17.1, 9, undefined]);
  await rm(file);
});

test('a large model never takes the RAM that keeps the computer stable', () => {
  assert.equal(mustStayLight(20, 30, 23, 5), true); // only 3 GB would be left
  assert.equal(mustStayLight(20, 30, 28, 5), false);
  assert.equal(mustStayLight(undefined, 30, 23, 5), true); // not measured yet
  assert.equal(shouldPin(17.1, 21, 5), false);
});
