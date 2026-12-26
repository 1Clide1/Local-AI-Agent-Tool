import assert from 'node:assert/strict';
import { test } from 'node:test';
import { correctWords } from '../src/server/hub/closeWords.js';
import { tooLarge } from '../src/server/hub/suggest.js';

const NAMES = ['unsloth/Qwen3.5-4B-GGUF', 'unsloth/Llama-3.2-3B-Instruct-GGUF', 'unsloth/gemma-4-E4B-it-GGUF', 'unsloth/Mistral-Small-GGUF'];

test('nearly the right name finds the model that exists', () => {
  assert.deepEqual(correctWords(['quen3.5', '4b'], NAMES), ['qwen3.5', '4b']);
  assert.deepEqual(correctWords(['lama', '3.2'], NAMES), ['llama', '3.2']);
  assert.deepEqual(correctWords(['mistrall'], NAMES), ['mistral']);
  // Nothing to correct, or too far away to guess.
  assert.equal(correctWords(['qwen3.5', '4b'], NAMES), undefined);
  assert.equal(correctWords(['math', 'cat'], NAMES), undefined);
});

test('a model that could never run here cannot be downloaded', () => {
  const machine = { gpuGb: 8, ramGb: 32, cpu: '', cores: 6, isLowSpec: false } as unknown as Parameters<typeof tooLarge>[1];
  assert.equal(tooLarge(20 * 1024 ** 3, machine), undefined);
  assert.match(tooLarge(60 * 1024 ** 3, machine) ?? '', /60 GB.*up to about 30 GB/);
});
