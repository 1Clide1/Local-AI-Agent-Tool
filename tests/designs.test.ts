import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESIGNS, designOf, lookNow, placeOf, settingsFor, turn } from '../src/client/designs.js';

test('the menu goes around in a circle, in both directions', () => {
  assert.deepEqual([turn(0, 1, 3), turn(2, 1, 3), turn(0, -1, 3)], [1, 0, 2]);
  assert.deepEqual([0, 1, 2].map((i) => placeOf(i, 0, 3)), [0, 1, -1]);
  assert.deepEqual([0, 1, 2].map((i) => placeOf(i, 2, 3)), [1, -1, 0]);
});

test('every choice is saved so that it comes back the same', () => {
  const before = { design: 'neo' as const, terminalStyle: true };
  for (const { id } of DESIGNS) assert.equal(designOf({ ...before, ...settingsFor(id) }), id);
  // The look behind the terminal is kept.
  assert.deepEqual(settingsFor('terminal'), { terminalStyle: true });
});

test('every device uses the chosen look', () => {
  assert.equal(lookNow('neo'), 'neo');
  assert.equal(lookNow('y2k'), 'y2k');
  assert.deepEqual(DESIGNS.map(({ id }) => id), ['neo', 'y2k', 'terminal']);
});
