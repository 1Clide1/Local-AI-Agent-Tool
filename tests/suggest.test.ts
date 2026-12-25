import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HubFile } from '../src/server/hub/huggingFace.js';
import { bestVersion } from '../src/server/hub/suggest.js';

const machine = { gpuGb: 8, ramGb: 32 };
const model = (id: string, architecture = 'llama') => ({ id, architecture, downloads: 1, createdAt: '2026-01-02', usesTools: true });
const file = (path: string, gib: number): HubFile => ({ path, bytes: gib * 1024 ** 3, url: '', sha256: '' });

test('picks the best version that fits the graphics card', () => {
  const files = [file('m-Q2_K.gguf', 2), file('m-Q4_K_M.gguf', 4), file('m-Q5_K_M.gguf', 5), file('m-Q6_K.gguf', 7), file('mmproj-Q4_K_M.gguf', 1)];
  const found = bestVersion(model('o/m'), files, machine);
  assert.equal(found?.file, 'm-Q5_K_M.gguf');
  assert.equal(found?.speed, 'fast');
});

test('rates models that need RAM and leaves out those that do not fit', () => {
  const files = [file('m-Q4_K_M-00001-of-00002.gguf', 10), file('m-Q4_K_M-00002-of-00002.gguf', 8)];
  const mixture = bestVersion(model('o/M-30B-A3B-GGUF'), files, machine);
  assert.equal(mixture?.speed, 'medium');
  assert.equal(mixture?.bytes, 18 * 1024 ** 3);
  assert.equal(bestVersion(model('o/M-27B-GGUF'), files, machine)?.speed, 'slow');
  assert.equal(bestVersion(model('o/M-GGUF', 'qwen3moe'), [file('m-Q4_K_M.gguf', 45)], machine), undefined);
  assert.equal(bestVersion(model('o/M-GGUF'), [file('m-Q2_K.gguf', 3)], machine), undefined);
});
