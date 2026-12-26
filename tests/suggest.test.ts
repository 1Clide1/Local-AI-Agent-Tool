import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HubFile, HubModel } from '../src/server/hub/huggingFace.js';
import { bestVersion, onePerOriginal, searchWords, sizeIn } from '../src/server/hub/suggest.js';

const machine = { gpuGb: 8, ramGb: 32 };
const laptop = { gpuGb: 0, ramGb: 7, isLowSpec: true };
const model = (id: string, more: Partial<HubModel> = {}): HubModel => ({ id, revision: 'a'.repeat(40), architecture: 'llama', parameters: 2e9, topics: [], downloads: 1, createdAt: '2026-01-02', isUsable: true, ...more });
const file = (path: string, gib: number): HubFile => ({ path, bytes: gib * 1024 ** 3, url: '', sha256: '' });

test('picks the best version that fits the graphics card, and says who quantized it', () => {
  const files = [file('m-Q2_K.gguf', 2), file('m-Q4_K_M.gguf', 4), file('m-Q5_K_M.gguf', 5), file('m-Q6_K.gguf', 7), file('mmproj-Q4_K_M.gguf', 1)];
  const { file: name, speed, quantizedBy, page } = bestVersion(model('someone/m'), files, machine) ?? {};
  assert.deepEqual({ name, speed, quantizedBy, page }, { name: 'm-Q5_K_M.gguf', speed: 'medium', quantizedBy: 'someone', page: 'https://huggingface.co/someone/m' });
});

test('rates models that need RAM and leaves out those that do not fit', () => {
  const files = [file('m-Q4_K_M-00001-of-00002.gguf', 10), file('m-Q4_K_M-00002-of-00002.gguf', 8)];
  const { speed, bytes } = bestVersion(model('o/M-30B-A3B-GGUF'), files, machine) ?? {};
  assert.deepEqual({ speed, bytes }, { speed: 'medium', bytes: 18 * 1024 ** 3 });
  assert.equal(bestVersion(model('o/M-27B-GGUF'), files, machine)?.speed, 'slow');
  assert.equal(bestVersion(model('o/M-GGUF', { architecture: 'qwen3moe' }), [file('m-Q4_K_M.gguf', 45)], machine), undefined);
  assert.equal(bestVersion(model('o/M-GGUF'), [file('m-Q2_K.gguf', 3)], machine), undefined);
});

test('weak computers get the smallest good version, and only formats that the engine can run', () => {
  const files = [file('m-Q4_K_M.gguf', 1.2), file('m-Q6_K.gguf', 1.6), file('m-IQ4_XS.gguf', 1.1)];
  assert.equal(bestVersion(model('o/m'), files, laptop)?.file, 'm-Q4_K_M.gguf');
  const ternary = [file('Ternary-M-PQ2_0.gguf', 0.4), file('Ternary-M-PTQ1_0.gguf', 0.4), file('Ternary-M-Q2_0.gguf', 0.5), file('dflash-Ternary-M-Q2_0.gguf', 0.1)];
  assert.equal(bestVersion(model('o/m'), ternary, laptop)?.file, 'Ternary-M-Q2_0.gguf');
  assert.equal(bestVersion(model('o/m'), [file('m-Q4_K_M.gguf', 4)], laptop), undefined);
});

test('keeps one version of each model: from Unsloth, or else the most downloaded', () => {
  const same = { original: 'Qwen/Q' };
  const models = [model('big/Q-GGUF', { ...same, downloads: 900 }), model('unsloth/Q-GGUF', { ...same, downloads: 5 }), model('a/Other', { downloads: 1 }), model('b/Other', { downloads: 2 })];
  assert.deepEqual(onePerOriginal(models).map((m) => m.id), ['unsloth/Q-GGUF', 'b/Other']);
});

test('finds the words in a description that say what a model is good at', () => {
  assert.deepEqual(searchWords('I want a small, fast model that is good at maths'), ['math']);
  assert.deepEqual(searchWords('something for programming in python'), ['code']);
  assert.deepEqual(searchWords('qwen coder'), ['qwen', 'code']);
  assert.deepEqual(searchWords('the best model'), []);
});

test('hears when somebody names the exact size of a model', () => {
  assert.deepEqual(['Qwen3 0.6B', 'a 4 b model', 'llama-3.2-3b', 'good at math', 'big model'].map(sizeIn), ['0.6b', '4b', '3b', undefined, undefined]);
});
