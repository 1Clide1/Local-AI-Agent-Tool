import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchArgs } from '../src/server/llama/args.js';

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
  assert.deepEqual([valueOf(quick, '--parallel'), valueOf(large, '--parallel')], ['4', '1']);
  assert.deepEqual([valueOf(quick, '--cache-ram'), valueOf(large, '--cache-ram')], ['8192', '1024']);
  assert.deepEqual([quick.includes('--kv-unified'), large.includes('--kv-unified')], [true, false]);
});

test('a small computer without a graphics card gets fewer threads and no extra caches', () => {
  const args = launchArgs({ model: 'm.gguf', memory: 'fast', hasGpu: false, fitsGpu: false, cores: 2, ramGb: 4, predictsAhead: false, alias: 'a', port: 1, contextTokens: 32768, promptCache: 'p', savedState: 's' });
  assert.ok(!args.includes('--moe-cache-fit'));
  assert.equal(args[args.indexOf('--threads') + 1], '2');
  assert.equal(args[args.indexOf('--cache-ram') + 1], '256');
});
