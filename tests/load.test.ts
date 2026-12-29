import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeLimit, leavesRam, loadOf, isRamFull, ramToLeave } from '../src/shared/load.js';

const computer = { system: 'Windows', gpuGb: 8, ramGb: 31.9, cpu: '' };
const [quick, medium, large] = [{ sizeGb: 2.55, fitsGpu: true }, { sizeGb: 5.3, fitsGpu: true }, { sizeGb: 29.8, fitsGpu: false }];

test('says for every model how much RAM it uses, and how much stays free', () => {
  assert.deepEqual([quick, large].map((model) => loadOf(model, computer)?.usage), ['light', 'heavy']);
  assert.match(loadOf(large, computer)?.text ?? '', /^Heavy RAM usage, about 3 GB stay free$/); // 3.4 GB were measured
  assert.match(loadOf(medium, computer)?.text ?? '', /fills the graphics card/);
  assert.equal(loadOf({ sizeGb: 24, fitsGpu: false }, computer)?.usage, 'medium');
  assert.equal(loadOf(quick, undefined), undefined);
});

test('the app only chooses models by itself that leave 5 GB of RAM', () => {
  assert.deepEqual([quick, large].map((model) => leavesRam(model, computer)), [true, false]);
  assert.equal(leavesRam({ sizeGb: 5, fitsGpu: false }, { ...computer, gpuGb: 0, ramGb: 16 }), false);
  assert.equal(leavesRam({ sizeGb: 1.3, fitsGpu: false }, { ...computer, gpuGb: 0, ramGb: 16 }), true);
});

test('the limit grows with the computer, and is 5 GB with 32 GB of RAM', () => {
  assert.deepEqual([8, 16, 32, 64].map((gb) => Math.round(freeLimit(gb))), [2, 3, 5, 10]);
  // Weak computers keep 2 to 3 GB, and only one with less than 8 GB less than that.
  assert.deepEqual([4, 8, 12, 15].map(freeLimit), [1, 2, 2.4, 3]);
});

test('with full power, 3 GB of RAM still stay free for a browser, and weak computers keep what they need', () => {
  assert.deepEqual([8, 16, 32, 64].map((gb) => Math.round(ramToLeave(gb, true))), [2, 3, 5, 10]);
  assert.deepEqual([4, 8, 16, 32, 64].map((gb) => ramToLeave(gb, false)), [1, 2, 3, 3, 3]);
});

test('animations rest only while a model runs that takes nearly all RAM', () => {
  const models = [{ id: 'heavy', sizeGb: 29.8, fitsGpu: false }, { id: 'small', sizeGb: 2.6, fitsGpu: true }];
  const settings = { computer: { system: 'Windows', gpuGb: 8, ramGb: 32, cpu: '' } } as Parameters<typeof isRamFull>[0]['settings'];
  const full = (id: string, state: 'ready' | 'starting' | 'stopped' = 'ready', engine: 'chat' | 'image' = 'chat') => isRamFull({ engine, model: { state, id }, models, settings });
  assert.deepEqual([full('heavy'), full('heavy', 'starting'), full('small'), full('heavy', 'stopped'), full('heavy', 'ready', 'image')], [true, true, false, false, false]);
});
