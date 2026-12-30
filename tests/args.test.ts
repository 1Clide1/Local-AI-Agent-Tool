import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillsCard } from '../src/shared/load.js';
import { cacheTypeOf, launchArgs } from '../src/server/llama/args.js';
import { threadsFor } from '../src/server/llama/hardware.js';

test('only models too big for the graphics card use the expert cache', () => {
  const options = { model: 'm.gguf', memory: 'fast' as const, hasGpu: true, cores: 6, ramGb: 32, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's' };
  assert.ok(launchArgs({ ...options, fitsGpu: false }).includes('--moe-cache-fit'));
  assert.ok(!launchArgs({ ...options, fitsGpu: false }).includes('--ubatch-size'));
  assert.ok(!launchArgs({ ...options, fitsGpu: false }).includes('--load-mode'));
  assert.ok(launchArgs({ ...options, fitsGpu: false, memory: 'light' }).includes('--load-mode'));
  assert.ok(launchArgs({ ...options, fitsGpu: false, memory: 'light' }).includes('--moe-cache-cpu-share'));
  assert.ok(!launchArgs({ ...options, fitsGpu: true }).includes('--moe-cache-cpu-share'));
  assert.ok(!launchArgs({ ...options, fitsGpu: true }).includes('--moe-cache-fit'));
});

test('a model on the graphics card serves several agents at once, and uses the free RAM for their conversations', () => {
  const options = { model: 'm.gguf', memory: 'fast' as const, hasGpu: true, cores: 6, ramGb: 32, predictsAhead: false, alias: 'a', port: 1, contextTokens: 131072, promptCache: 'p', savedState: 's' };
  const valueOf = (args: string[], name: string) => args[args.indexOf(name) + 1];
  const [quick, large] = [launchArgs({ ...options, fitsGpu: true }), launchArgs({ ...options, fitsGpu: false })];
  assert.deepEqual([valueOf(quick, '--parallel'), valueOf(large, '--parallel')], ['6', '1']);
  assert.deepEqual([valueOf(quick, '--cache-ram'), valueOf(large, '--cache-ram')], ['4096', '256']);
  // Next to other programs it takes less, and never what has to stay free.
  assert.deepEqual([14, 9, 6].map((freeGb) => valueOf(launchArgs({ ...options, fitsGpu: true, freeGb }), '--cache-ram')), ['2048', '256', '256']);
  assert.deepEqual([quick.includes('--kv-unified'), large.includes('--kv-unified')], [true, false]);
  // One that only just fits leaves a quarter of the card free with smaller packages.
  assert.deepEqual([false, true].map((isTight) => valueOf(launchArgs({ ...options, fitsGpu: true, isTight }), '--ubatch-size')), ['2048', '512']);
  const tight = (contextTokens: number) => launchArgs({ ...options, fitsGpu: true, isTight: true, contextTokens });
  assert.deepEqual([32768, 65536].map((size) => [valueOf(tight(size), '--parallel'), valueOf(tight(size), '--fit-target')]), [['2', '512'], ['2', '512']]);
  assert.deepEqual([2.6, 5.4].map((sizeGb) => fillsCard({ sizeGb, fitsGpu: true }, 8)), [false, true]);
});

test('a small computer without a graphics card gets fewer threads and no extra caches', () => {
  const args = launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu: false, fitsGpu: false, cores: 2, ramGb: 4, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's' });
  assert.ok(!args.includes('--moe-cache-fit'));
  assert.equal(args[args.indexOf('--threads') + 1], '2');
  assert.equal(args[args.indexOf('--threads-batch') + 1], '3', 'reading uses three quarters of the processor');
  assert.equal(args[args.indexOf('--cache-ram') + 1], '256');
  const light = launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu: false, fitsGpu: false, cores: 2, ramGb: 4, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's', lowSpec: true });
  assert.equal(light[light.indexOf('--cache-disk-max-size') + 1], '512');
  assert.equal(light[light.indexOf('--ctx-checkpoints') + 1], '3');
});

test('a large model uses the graphics card up to the limit of 75%, with what the desktop takes', () => {
  const args = launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu: true, fitsGpu: false, cores: 6, ramGb: 32, predictsAhead: true, alias: 'a', port: 1, contextTokens: 65536, promptCache: 'p', savedState: 's' });
  assert.equal(args[args.indexOf('--fit-target') + 1], '724');
});

test('only Qwen 4 that shares the RAM stores its conversation in half the space', () => {
  assert.equal(cacheTypeOf('C:/models/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf', false, true), 'q4_0');
  assert.equal(cacheTypeOf('C:/models/Qwen3.5-9B-Q4_K_M.gguf', true, true), 'q8_0');
  assert.equal(cacheTypeOf('C:/models/Qwen4-35B-A3B-UD-IQ4_XS.gguf', false, false), 'q8_0');
});

test('only Qwen 4 stores its conversation in half the space, and models that share the RAM keep few points of return', () => {
  const args = (model: string, fitsGpu: boolean) => launchArgs({ model, memory: 'fast', hasGpu: true, fitsGpu, cores: 6, ramGb: 32, predictsAhead: true, alias: 'a', port: 1, contextTokens: 114688, promptCache: 'p', savedState: 's' });
  const valueOf = (list: string[], name: string) => list[list.indexOf(name) + 1];
  const [qwen, other, small] = [args('C:/models/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf', false), args('C:/Qwen4-35B-A3B/inkling.gguf', false), args('C:/models/small.gguf', true)];
  assert.deepEqual([qwen, other, small].map((list) => [valueOf(list, '--cache-type-k'), valueOf(list, '--cache-type-v')]), [['q4_0', 'q4_0'], ['q8_0', 'q8_0'], ['q8_0', 'q8_0']]);
  assert.deepEqual([valueOf(qwen, '--ctx-checkpoints'), small.includes('--ctx-checkpoints')], ['8', false]);
});

test('with little RAM, some layers stay on the graphics card and nothing extra is kept', () => {
  const args = (lean?: { layersInRam?: number }) => launchArgs({ model: 'm.gguf', memory: 'fast', pin: true, hasGpu: true, fitsGpu: false, cores: 6, ramGb: 32, predictsAhead: true, alias: 'a', port: 1, contextTokens: 114688, promptCache: 'p', savedState: 's', ...(lean ? { lean } : {}) });
  const valueOf = (list: string[], name: string) => (list.includes(name) ? list[list.indexOf(name) + 1] : undefined);
  const of = (list: string[]) => ['--n-cpu-moe', '--ctx-checkpoints', '--cache-ram', '--fit-target', '--load-mode'].map((name) => valueOf(list, name));
  assert.deepEqual(of(args()), [undefined, '8', '256', '724', 'dio']);
  assert.deepEqual(of(args({})), [undefined, '3', '256', '724', 'dio']);
  assert.deepEqual(of(args({ layersInRam: 39 })), ['39', '3', '256', '976', 'dio']);
});

test('with full power, a model that shares the RAM may fill the graphics card, and one processor stays free', () => {
  const args = (limitsPower: boolean, hasGpu: boolean) => launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu, fitsGpu: false, cores: 4, processors: 8, ramGb: 32, predictsAhead: false, alias: 'a', port: 1, contextTokens: 114688, promptCache: 'p', savedState: 's', limitsPower });
  const valueOf = (list: string[], name: string) => list[list.indexOf(name) + 1];
  assert.deepEqual([true, false].map((limits) => valueOf(args(limits, true), '--fit-target')), ['724', '512']);
  assert.deepEqual([true, false].map((limits) => valueOf(args(limits, false), '--threads-batch')), ['6', '7']);
  for (const all of [1, 2, 4, 12]) assert.ok(threadsFor(64, all, false) < Math.max(2, all), `${all}`);
});

test('no engine ever gets the whole processor, however small it is', () => {
  for (const all of [2, 4, 6, 8, 12, 16, 32]) for (const wish of [1, 2, 4, 6, 64]) assert.ok(threadsFor(wish, all) < all && threadsFor(wish, all) >= 1, `${wish} of ${all}`);
  assert.deepEqual([threadsFor(6, 12), threadsFor(6, 4), threadsFor(4, 4), threadsFor(1, 1)], [6, 3, 3, 1]);
  const args = launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu: false, fitsGpu: false, cores: 2, processors: 2, ramGb: 4, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's' });
  assert.deepEqual([args[args.indexOf('--threads') + 1], args[args.indexOf('--threads-batch') + 1]], ['1', '1']);
});
