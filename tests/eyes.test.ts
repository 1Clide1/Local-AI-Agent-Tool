import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eyesByQuality, eyesNote, eyesOf } from '../src/shared/eyes.js';

const model = (id: string, sizeGb: number, more: { canSee?: boolean; fitsGpu?: boolean; right?: number } = {}) =>
  ({ id, sizeGb, fitsGpu: more.fitsGpu ?? true, canSee: more.canSee ?? true, reliability: { right: more.right ?? 5, of: 10 } });

test('the best model that can see looks at photos, unless the user chose another one', () => {
  const small = model('small', 2.6), good = model('good', 5.6, { right: 9 }), huge = model('huge', 20, { fitsGpu: false, right: 10 }), blind = model('blind', 5, { canSee: false, right: 10 });
  const all = [huge, small, blind, good];
  assert.deepEqual(eyesByQuality(all).map((m) => m.id), ['good', 'small', 'huge']);
  assert.equal(eyesOf(all)?.id, 'good');
  assert.equal(eyesOf(all, 'small')?.id, 'small');
  // Deleted meanwhile, or one that cannot see: then the best takes over again.
  for (const chosen of ['gone', 'blind', '']) assert.equal(eyesOf(all, chosen)?.id, 'good', chosen);
  assert.equal(eyesOf([blind]), undefined);
  assert.match(eyesNote(huge), /Slow.*do not fit/);
  assert.match(eyesNote(small), /Quick/);
});
