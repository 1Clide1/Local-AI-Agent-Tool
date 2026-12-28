import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Patience } from '../src/server/agents/patience.js';

const MINUTE = 60_000;
/** The minutes at which another model is looked for. */
const looks = (minutes: number, hasProgress: (minute: number) => boolean) => {
  const patience = new Patience();
  return Array.from({ length: minutes }, (_, i) => i + 1).filter((minute) => {
    if (hasProgress(minute)) patience.sawProgress();
    return patience.passed(MINUTE);
  });
};

test('a model that gets nowhere is replaced after ten minutes, and not asked about all the time', () => {
  assert.deepEqual(looks(13, () => false), [11, 12, 13]);
});

test('a model that gets on with a large job keeps it, but not for hours', () => {
  assert.deepEqual(looks(60, (minute) => minute % 5 === 0), []);
  assert.equal(looks(70, (minute) => minute % 5 === 0)[0], 61);
});
