import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeModel, modelToUse, shownModels } from '../src/server/llama/describe.js';
import type { Model } from '../src/server/llama/models.js';

const model = (id: string, sizeGb: number, defaultContext: number): Model => ({ id, sizeGb, defaultContext, maxContext: 131_072, fitsGpu: false, hasGpu: false, canUseTools: true, path: '', parts: [], predictsAhead: false }) as unknown as Model;
const [large, small] = [model('Some-30B-A1.5B-Q4_K_M', 12, 131_072), model('Some-2B-Q4_K_M', 1.3, 32_768)];
const weak = { lowSpec: 'auto' as const, computer: { system: 'Windows', gpuGb: 0, ramGb: 8, cpu: '' } };

test('a weak computer starts with a model that leaves it enough RAM, until the user picks another one', () => {
  assert.equal(modelToUse([large, small], weak)?.id, small.id);
  assert.equal(modelToUse([large, small], { ...weak, lastModel: large.id })?.id, small.id);
  assert.equal(modelToUse([large], weak)?.id, large.id);
  assert.equal(modelToUse([large, small], { ...weak, lowSpec: 'off' })?.id, large.id, 'without low-spec mode, the one that remembers more');
});

test('low-spec mode does not look at pictures, also with a model that could', () => {
  const seeing = { ...small, vision: 'mmproj.gguf' };
  assert.equal(describeModel(seeing, weak).canSee, undefined);
  assert.equal(describeModel(seeing, { ...weak, lowSpec: 'off' }).canSee, true);
});

test('a weak computer does not show a model that is too large, if a smaller one is there', () => {
  assert.deepEqual(shownModels([large, small], weak).map(({ id }) => id), [small.id]);
  assert.deepEqual(shownModels([large], weak).map(({ id }) => id), [large.id]);
  assert.deepEqual(shownModels([large, small], { ...weak, lowSpec: 'off' }).map(({ id }) => id), [large.id, small.id]);
});
