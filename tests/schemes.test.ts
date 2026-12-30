import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHEMES, isScheme } from '../src/client/schemes.js';

test('there are six named colour schemes, and Main Squeeze is first', () => {
  assert.equal(SCHEMES.length, 6);
  assert.equal(SCHEMES[0]?.id, 'squeeze');
  assert.equal(SCHEMES[0]?.name, 'Main Squeeze');
  assert.equal(new Set(SCHEMES.map(({ name }) => name)).size, 6);
});

test('only the six scheme names are accepted', () => {
  assert.equal(isScheme('blush'), true);
  assert.equal(SCHEMES.at(-1)?.name, 'Pink Hour');
  assert.equal(isScheme('purple'), false);
  assert.equal(isScheme(null), false);
});
