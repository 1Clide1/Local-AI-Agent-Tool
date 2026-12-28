import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contextFacts } from '../src/shared/contextSpeed.js';

const QWEN = 'Qwen4-35B-A3B-UD-IQ4_XS';

test('explains what a context size costs and gives', () => {
  const small = contextFacts(QWEN, 32768);
  const standard = contextFacts(QWEN, 131072);
  const large = contextFacts(QWEN, 262144);
  assert.deepEqual([small.slower, standard.slower, large.slower], [0, 21, 44]);
  assert.equal(standard.speed, 32);
  assert.ok(small.room < standard.room && standard.room < large.room);
  assert.ok(standard.linesOfCode > 1000);
});

test('estimates sizes between the measured ones', () => {
  const { speed = 0 } = contextFacts(QWEN, 98304);
  assert.ok(speed > 31.8 && speed < 36);
  assert.equal(contextFacts(QWEN, 16384).speed, 40);
  assert.equal(contextFacts(QWEN, 524288).speed, 22);
});

test('does not claim speeds for models that were not measured', () => {
  assert.equal(contextFacts('some-other-model', 32768).speed, undefined);
  assert.equal(contextFacts('google_gemma-4-E4B-it-Q4_K_M', 131072).slower, 1);
});
