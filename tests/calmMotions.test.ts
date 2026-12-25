import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOTIONS, motionAfter } from '../src/client/calmMotions.js';

test('ten animations take turns as the app is used', () => {
  assert.equal(MOTIONS.length, 10);
  assert.equal(new Set(MOTIONS.map((m) => m.name)).size, 10);
  assert.deepEqual([0, 9, 10, 95, 99, 100, 1005].map((minutes) => motionAfter(minutes, 10)), [0, 0, 1, 9, 9, 0, 0]);
});

test('dots move slowly and stay near the screen for hours', () => {
  for (const { name, dots, place } of MOTIONS) {
    let biggestStep = 0;
    for (const seconds of [0, 1, 60, 3600, 86_400]) {
      for (let i = 0; i < dots; i++) {
        const here = place(i, i / dots, 0.5, seconds);
        const next = place(i, i / dots, 0.5, seconds + 1 / 60);
        assert.ok(here.every(Number.isFinite), name);
        assert.ok(Math.abs(here[0]) < 24 && Math.abs(here[1]) < 14 && here[2] > -24 && here[2] < 8, `${name} leaves the screen: ${here.join()}`);
        const step = Math.hypot(...here.map((v, d) => v - (next[d] ?? 0)));
        if (step < 10) biggestStep = Math.max(biggestStep, step); // a dot that starts again at the other side jumps
      }
    }
    assert.ok(biggestStep < 0.06, `${name} moves too fast: ${biggestStep}`);
  }
});
