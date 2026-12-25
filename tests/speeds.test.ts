import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateTokens, speedFor } from '../src/server/hub/speed.js';
import { speedIn } from '../src/server/llama/speeds.js';

const GIB = 1024 ** 3;
const pc = { gpu: 'NVIDIA GeForce RTX 3070', gpuGb: 8, ramGb: 32 };
const plain = (id: string) => ({ id, parameters: 0 });

test('estimates agree with what was measured on an RTX 3070', () => {
  const near = (value: number, measured: number) => assert.ok(Math.abs(value - measured) / measured < 0.1, `${value} instead of ${measured}`);
  near(estimateTokens(plain('Qwen2.5-Coder-7B'), 4.36 * GIB, pc), 80);
  near(estimateTokens(plain('Qwen4-35B-A3B'), 29.8 * GIB, pc), 42);
});

test('only models with at least 100 tokens per second count as fast', () => {
  assert.deepEqual([99, 100, 14, 13].map(speedFor), ['medium', 'fast', 'medium', 'slow']);
  assert.equal(speedFor(estimateTokens(plain('Small-3B'), 2 * GIB, pc)), 'fast');
  assert.equal(speedFor(estimateTokens(plain('Large-27B'), 16 * GIB, pc)), 'slow');
});

test("reads the writing speed from the engine's log, and not the reading speed", () => {
  const line = (kind: string, tokens: number, speed: number) => `slot print_timing: id  0 | task 1 | ${kind} =    2323.68 ms /   ${tokens} tokens (    2.76 ms per token,   ${speed} tokens per second)\n`;
  assert.equal(speedIn(line('prompt eval time', 841, 361.93) + line('       eval time', 350, 41.6)), 42);
  assert.equal(speedIn(line('prompt eval time', 841, 361.93) + line('       eval time', 4, 22.46)), undefined);
});

test('a model that reads its layers several times is not promised to be quick', () => {
  const tokens = estimateTokens({ id: 'unsloth/Inkling-2-Mini-GGUF', architecture: 'inkling2_loop', parameters: 26e9 }, 14.65 * GIB, pc);
  assert.ok(Math.abs(tokens - 21) <= 2, String(tokens));
});
