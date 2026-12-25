import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dotAt } from '../src/client/Dots.js';

test('the loading circles stay in view and never jump, also between motions', () => {
  for (let i = 0; i < 5; i++) {
    let before = dotAt(i, 0);
    for (let ms = 10; ms < 40_000; ms += 10) {
      const dot = dotAt(i, ms);
      assert.ok(Math.hypot(dot.x, dot.y) + dot.r <= 21, `dot ${i} at ${ms} ms`);
      assert.ok(Math.hypot(dot.x - before.x, dot.y - before.y) < 1.5, `dot ${i} jumped at ${ms} ms`);
      before = dot;
    }
  }
});
