import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveSpeed } from '../src/server/llama/liveSpeed.js';

const slot = (id: number, task: number, count: number, isBusy = true) => ({ id, id_task: task, is_processing: isBusy, next_token: [{ n_decoded: count }] });

test('adds up what all agents write, and forgets it when they stop', async () => {
  let now = 0;
  let slots: unknown = [slot(0, 1, 10), slot(1, 2, 0), slot(2, 3, 0, false)];
  const speed = new LiveSpeed(async () => slots, () => now);
  assert.equal(await speed.read(), undefined);
  now = 1000;
  slots = [slot(0, 1, 90), slot(1, 2, 70), slot(2, 3, 0, false)];
  assert.deepEqual(await speed.read(), { tokensPerSecond: 150, writing: 2 });
  // Another window asks right after it and gets the same answer.
  now = 1100;
  slots = 'broken';
  assert.deepEqual(await speed.read(), { tokensPerSecond: 150, writing: 2 });
  // A new answer starts at zero.
  now = 2000;
  slots = [slot(0, 9, 40)];
  assert.deepEqual(await speed.read(), { tokensPerSecond: 40, writing: 1 });
  now = 9000;
  slots = [slot(0, 9, 40, false)];
  assert.equal(await speed.read(), undefined);
});
