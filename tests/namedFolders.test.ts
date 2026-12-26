import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isNamed, namedFolders } from '../src/server/agents/namedFolders.js';

const GOAL = 'there is a folder im my coding folder call top 10 money. i want the app to be re-write as a react node js app that is written in typescript';

test('knows which folder is meant, however it is written', () => {
  for (const name of ['top-10-money', 'Top 10 Money', 'top_10_money', 'top10money']) assert.equal(isNamed(GOAL, name), true, name);
  // A single common word only counts next to a word such as "folder".
  assert.equal(isNamed('Look into the notes folder', 'notes'), true);
  assert.equal(isNamed('Write some notes about birds', 'notes'), false);
  for (const name of ['money', 'react-node', 'top-10', 'src', 'typescript-app-2']) assert.equal(isNamed('i want 10 ideas', name), false, name);
});

test('finds it on the computer, and prefers it to the folder around it', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'named-'));
  try {
    for (const name of ['coding/top-10-money/src', 'coding/other-app', 'coding/node_modules/top-10-money', '.hidden/top-10-money']) await mkdir(path.join(dir, name), { recursive: true });
    assert.deepEqual(await namedFolders(GOAL, [dir]), [path.join(dir, 'coding', 'top-10-money')]);
    assert.deepEqual(await namedFolders('Build a clock', [dir]), []);
    // A path that is written out counts exactly, also with more words after it.
    const whole = path.join(dir, 'coding', 'other-app');
    for (const goal of [`Go to ${whole}, tell me what is in it`, `Look into "${whole}" please`, `Work in ${whole} and add a file.`]) assert.deepEqual(await namedFolders(goal, [dir]), [whole], goal);
    assert.deepEqual(await namedFolders(`Go to the folder ${path.join(dir, 'missing', 'top-10-money')}`, [dir]), []);
    assert.deepEqual(await namedFolders('Fix the project other app', [dir, path.join(dir, 'missing')]), [path.join(dir, 'coding', 'other-app')]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
