import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESIGNS, designOf, lookNow, placeOf, settingsFor, turn } from '../src/client/designs.js';

test('the menu goes around in a circle, in both directions', () => {
  assert.deepEqual([turn(0, 1, 4), turn(3, 1, 4), turn(0, -1, 4)], [1, 0, 3]);
  assert.deepEqual([0, 1, 2, 3].map((i) => placeOf(i, 0, 4)), [0, 1, 2, -1]);
  assert.deepEqual([0, 1, 2, 3].map((i) => placeOf(i, 3, 4)), [1, 2, -1, 0]);
});

test('every choice is saved so that it comes back the same', () => {
  const before = { design: 'neo' as const, terminalStyle: true };
  for (const { id } of DESIGNS) assert.equal(designOf({ ...before, ...settingsFor(id) }), id);
  // The look behind the terminal is kept.
  assert.deepEqual(settingsFor('terminal'), { terminalStyle: true });
});

test('the choice is for computers, and phones keep the look of their system', () => {
  assert.deepEqual([undefined, 'iPhone', 'iPad', 'Android phone'].map((device) => lookNow('y2k', device)), ['y2k', 'glass', 'glass', 'galaxy']);
});
