import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomCorners } from '../src/client/ui/corners.js';

test('every button is square with a few rounded corners, and they differ', () => {
  const all = Array.from({ length: 400 }, () => randomCorners());
  for (const corners of all) {
    const sizes = corners.split(' ').map(parseFloat);
    assert.equal(sizes.length, 4);
    const rounded = sizes.filter((size) => size >= 7).length;
    assert.ok(rounded >= 1 && rounded <= 3 && sizes.every((size) => size <= 2 || (size >= 7 && size <= 12)), corners);
  }
  assert.ok(new Set(all).size > 100);
});
