import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scrollToMiddle } from '../src/client/menuScroll.js';

test('a menu scrolls until the chosen line is in the middle', () => {
  const list = { top: 100, height: 400, scrolled: 0 };
  assert.equal(scrollToMiddle(list, { top: 1100, height: 100 }), 850);
  // It is the same place when the list has already scrolled.
  assert.equal(scrollToMiddle({ ...list, scrolled: 600 }, { top: 500, height: 100 }), 850);
});

test('a menu stays at the top for a line that is there already', () => {
  assert.equal(scrollToMiddle({ top: 100, height: 400, scrolled: 0 }, { top: 130, height: 100 }), 0);
});

test('a line taller than the list, as on a small phone, shows its start', () => {
  assert.equal(scrollToMiddle({ top: 100, height: 200, scrolled: 0 }, { top: 700, height: 300 }), 600);
});
