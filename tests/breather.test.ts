import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Breather } from '../src/server/agents/breather.js';

test('long work gets breaks, so that the computer works 75 percent of the time', () => {
  let now = 0;
  const breather = new Breather(() => now);
  now = 10_000;
  assert.equal(breather.next(), 0); // short work needs none
  now = 30_000;
  assert.equal(breather.next(), 10_000);
  // The others of the team rest too, until the same moment.
  now = 34_000;
  assert.equal(breather.next(), 6_000);
  now = 40_000;
  assert.equal(breather.next(), 0);
  now = 70_000;
  assert.equal(breather.next(), 10_000);
});

test('waiting for the user counts as a break, and no break takes long', () => {
  let now = 0;
  const breather = new Breather(() => now);
  now = 500_000;
  breather.wasIdle();
  assert.equal(breather.next(), 0);
  now = 1_500_000;
  assert.equal(breather.next(), 50_000);
});

test('with full power, agents work without breaks', () => {
  let now = 0;
  const breather = new Breather(() => now, false);
  now = 600_000;
  assert.equal(breather.next(), 0);
});
