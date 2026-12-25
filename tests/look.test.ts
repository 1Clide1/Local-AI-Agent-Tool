import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VARIANTS, nextVariant, springEasing } from '../src/client/sectionMotion.js';
import { shortResult, toolTarget } from '../src/client/ToolLine.js';

test('the change of the section has 5 to 10 variants of one movement, and never repeats one directly', () => {
  assert.ok(VARIANTS.length >= 5 && VARIANTS.length <= 10);
  for (const v of VARIANTS) assert.ok(v.side >= 30 && v.side <= 70 && Math.abs(v.rise) <= 10 && Math.abs(v.turn) <= 0.5 && v.ms <= 500);
  let before = nextVariant(0);
  for (let i = 0; i < 200; i++) {
    const now = nextVariant(Math.random());
    assert.notEqual(now, before);
    before = now;
  }
});

test('the spring starts at rest, swings a little and ends in its place', () => {
  for (const { swing } of VARIANTS) {
    const points = /linear\((.*)\)/.exec(springEasing(swing))?.[1]?.split(', ').map(Number) ?? [];
    assert.equal(points[0], 0);
    assert.equal(points.at(-1), 1);
    assert.ok(Math.max(...points) < 1.12, String(Math.max(...points)));
    assert.ok(Math.abs((points.at(-2) ?? 0) - 1) < 0.02);
  }
});

test('the tree says in a few words what was done and what came out', () => {
  assert.equal(toolTarget({ file_path: 'C:\\a\\long\\way\\src\\app.js' }), 'src/app.js');
  assert.equal(toolTarget({ tasks: [1, 2] }), '2 tasks');
  const call = (name: string, result?: string, isError = false) => ({ id: 'a', name, input: {}, ...(result === undefined ? {} : { result }), isError });
  assert.equal(shortResult(call('Bash')), 'Running…');
  assert.equal(shortResult(call('Bash', 'one\ntwo\nthree')), 'one … 2 more');
  assert.equal(shortResult(call('Read', 'a\nb')), '2 lines');
  assert.equal(shortResult(call('Bash', 'Exit code 1\nTypeError: x', true)), 'TypeError: x');
});

