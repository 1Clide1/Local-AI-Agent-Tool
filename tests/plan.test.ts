import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { isPacmanGoal, mayHaveParts, PACMAN_PARTS, safeParts } from '../src/server/agents/plan.js';

const FOLDER = path.resolve('work');
const part = (title: string, ...files: string[]) => ({ title, files, task: 'x' });

test('only goals that could have several parts are planned', () => {
  for (const goal of ['Write stack.js and roman.js', 'Build two modules with tests', 'Build a small web app with a server and a page']) assert.equal(mayHaveParts(goal), true, goal);
  for (const goal of ['What is 17 times 6?', 'Create a file hello.txt that contains exactly: Good morning', 'Fix the bug in average.js']) assert.equal(mayHaveParts(goal), false, goal);
});

test('parts only run at the same time if every file belongs to one of them', () => {
  assert.equal(safeParts([part('A', 'a.js', 'a.test.js'), part('B', 'src/b.js')], FOLDER).length, 2);
  assert.deepEqual(safeParts([part('A', 'a.js'), part('B', './A.js')], FOLDER), []);
  assert.deepEqual(safeParts([part('A', 'a.js'), part('B')], FOLDER), []);
  assert.deepEqual(safeParts([part('A', 'a.js'), part('B', '../b.js')], FOLDER), []);
  assert.deepEqual(safeParts([part('A', 'a.js')], FOLDER), []);
});

test('the long coding session has a fixed split that keeps every file in one part', () => {
  assert.equal(isPacmanGoal('Build a Pac-Man clone drawn with Three.js'), true);
  assert.equal(safeParts(PACMAN_PARTS, FOLDER).length, 3);
});
