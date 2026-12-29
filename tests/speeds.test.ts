import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateTokens, speedFor } from '../src/server/hub/speed.js';
import { bestFirst, bestOf, byDefault, defaultModel, drawbacksOf, performanceOf } from '../src/shared/modelAdvice.js';
import { blend, speedIn } from '../src/server/llama/speeds.js';

const GIB = 1024 ** 3;
const pc = { gpu: 'NVIDIA GeForce RTX 3070', gpuGb: 8, ramGb: 32 };
const plain = (id: string) => ({ id, parameters: 0 });

test('estimates agree with what was measured on an RTX 3070', () => {
  const near = (value: number, measured: number) => assert.ok(Math.abs(value - measured) / measured < 0.1, `${value} instead of ${measured}`);
  near(estimateTokens(plain('Qwen2.5-Coder-7B'), 4.36 * GIB, pc), 80);
  near(estimateTokens(plain('Qwen4-35B-A3B'), 29.8 * GIB, pc), 42);
  near(estimateTokens(plain('Llama-3.2-3B'), 2.46 * GIB, pc), 121);
  near(estimateTokens(plain('unsloth/Qwen3.5-4B-GGUF'), 2.55 * GIB, pc), 95);
});

test('only models with at least 80 tokens per second count as fast', () => {
  assert.deepEqual([79, 80, 14, 13].map(speedFor), ['medium', 'fast', 'medium', 'slow']);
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

test('every installed model says what speaks against it, and the quickest and the best one are named', () => {
  const model = (id: string, sizeGb: number, tokensPerSecond: number, more = {}) => ({ id, sizeGb, tokensPerSecond, fitsGpu: sizeGb < 6, defaultContext: 131072, speed: speedFor(tokensPerSecond), ...more });
  const [small, main, slow] = [model('small', 2.5, 95), model('main', 30, 42), model('huge', 40, 5)];
  assert.deepEqual(bestOf([small, main, slow]), { quickest: 'small', best: 'main' });
  assert.deepEqual(bestOf([small]), {});
  assert.match(drawbacksOf(small), /mistakes/);
  assert.match(drawbacksOf(main), /30 GB/);
  assert.match(drawbacksOf(slow), /^Too slow/);
  assert.match(drawbacksOf(model('short', 5, 80, { defaultContext: 32768 })), /remembers less/i);
});

test('the default is the most capable model that is quick and has a large context, or else a slower one that remembers more', () => {
  const model = (id: string, sizeGb: number, tokensPerSecond: number, context = 131072) => ({ id, sizeGb, tokensPerSecond, context });
  const [small, main, short, large] = [model('Qwen3.5-4B', 2.6, 95), model('Qwen4-35B-A3B-UD-IQ4_XS', 30, 45), model('Coder-7B', 4.4, 80, 32768), model('Inkling-2-Mini', 14.7, 21)];
  assert.equal(defaultModel([small, main, short, large])?.id, small.id);
  assert.equal(defaultModel([main, short, large])?.id, main.id);
  assert.equal(defaultModel([small, { ...main, tokensPerSecond: 85 }])?.id, main.id); // on a stronger computer
  assert.equal(defaultModel([short, large])?.id, short.id);
  assert.equal(defaultModel([{ ...small, tokensPerSecond: 70 }, main])?.id, small.id);
  assert.equal(defaultModel([{ ...main, context: 65536 }, short])?.id, main.id);
  assert.equal(defaultModel([{ ...main, context: 32768 }, short])?.id, short.id);
  assert.equal(defaultModel<typeof small>([]), undefined);
});

test('every model says how it performs here', () => {
  const model = (id: string, sizeGb: number, fitsGpu: boolean, defaultContext: number, tokensPerSecond: number) => performanceOf({ id, sizeGb, fitsGpu, defaultContext, tokensPerSecond, isMeasured: true, speed: speedFor(tokensPerSecond) });
  assert.deepEqual(model('Qwen3.5-4B', 2.6, true, 131072, 95).facts, ['95 tokens per second', 'remembers 128K', '2.6 GB']);
  assert.match(model('Qwen3.5-4B', 2.6, true, 131072, 95).goodFor, /several agents/);
  assert.match(model('Qwen4', 30, false, 65536, 48).goodFor, /building software/);
  assert.match(model('Inkling', 14.7, false, 65536, 21).goodFor, /time does not matter/);
  assert.match(model('Qwen2.5-Coder-7B', 4.4, true, 32768, 80).goodFor, /Short coding/);
});

test('the menu starts with the default, and then the quickest', () => {
  const model = (id: string, sizeGb: number, tokensPerSecond: number, defaultContext: number) => ({ id, sizeGb, tokensPerSecond, defaultContext });
  assert.deepEqual(byDefault([model('main', 30, 45, 65536), model('tiny', 2, 128, 49152), model('small', 2.6, 95, 131072)]).map(({ id }) => id), ['small', 'tiny', 'main']);
});

test('agents that share a model hardly change its measured speed', () => {
  assert.equal(blend(undefined, 80), 80);
  assert.equal(blend(90, 60), 89);
  assert.equal(blend(80, 90), 85);
});

test('recommends the models that are right most often and still quick', () => {
  const model = (modelId: string, right: number, of: number, tokensPerSecond: number) => ({ modelId, reliability: { right, of }, tokensPerSecond });
  const all = [model('Untested-7B', 0, 0, 90), model('Quick-but-wrong-3B', 3, 18, 120), model('Good-4B', 24, 28, 95), model('Better-9B', 18, 18, 55), model('Right-but-slow-30B', 18, 18, 4), model('Qwen4-35B-A3B-UD-IQ4_XS', 10, 10, 45)];
  const order = (computer: { gpuGb: number; ramGb: number }) => bestFirst(all, computer).map(({ modelId }) => modelId.split('-')[0]);
  assert.deepEqual(order({ gpuGb: 8, ramGb: 16 }), ['Better', 'Qwen4', 'Good', 'Untested', 'Right', 'Quick']);
  assert.equal(order({ gpuGb: 8, ramGb: 32 })[0], 'Qwen4');
});
