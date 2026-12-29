import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { Statistics } from '../src/server/statistics.js';

let folder: string;
let statistics: Statistics;
beforeEach(() => {
  folder = mkdtempSync(path.join(os.tmpdir(), 'statistics-'));
  statistics = new Statistics(folder);
});
afterEach(() => {
  statistics.close();
  rmSync(folder, { recursive: true, force: true });
});
const coding = { modelId: 'Small-9B', sizeGb: 5.4, isCoding: true, rounds: 3 };

test('keeps how a model did, also after the app started again and the model is gone', () => {
  statistics.add({ ...coding, isRight: true, minutes: 30, tokensPerSecond: 50 });
  statistics.add({ ...coding, isRight: false, minutes: 90, tokensPerSecond: 40 });
  statistics.add({ ...coding, isCoding: false, isRight: true, minutes: 2 });
  statistics.close();
  const again = new Statistics(folder);
  const [model, ...others] = again.all();
  again.close();
  assert.deepEqual(others, []);
  // The time counts only for work that led to something.
  assert.deepEqual({ ...model, lastAt: undefined }, { id: 'Small-9B', sizeGb: 5.4, tests: { right: 0, of: 0 }, coding: { right: 1, of: 2 }, other: { right: 1, of: 1 }, codingMinutes: 30, tokensPerSecond: 45, lastAt: undefined });
});

test('the menu knows a new result at once', () => {
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 0, of: 0 });
  assert.ok(!existsSync(path.join(folder, 'statistics.db')), 'a look makes no file');
  statistics.add({ ...coding, isRight: true, minutes: 30 });
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 1, of: 1 });
});

test('a test counts every job once with its latest result, and the menu counts all of them', () => {
  const did = (job: string, isRight: boolean) => statistics.addTest({ modelId: 'Small-9B', sizeGb: 5.4, job, isRight, seconds: 20 });
  did('bug', false);
  did('bug', true);
  did('data', false);
  assert.deepEqual(statistics.all().map(({ id, tests }) => [id, tests]), [['Small-9B', { right: 1, of: 2 }]]);
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 1, of: 3 });
  statistics.add({ ...coding, isRight: true, minutes: 30 });
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 2, of: 4 });
});

test('takes over what an older version of the app had counted, but only once', () => {
  writeFileSync(path.join(folder, 'track-record.json'), JSON.stringify({ 'Old-4B': { right: 2, of: 3 } }));
  assert.deepEqual(statistics.reliabilityOf('Old-4B'), { right: 2, of: 3 });
  statistics.close();
  const again = new Statistics(folder);
  assert.deepEqual(again.reliabilityOf('Old-4B'), { right: 2, of: 3 });
  again.close();
});

test('a broken file does not stop the app', (t) => {
  t.mock.method(console, 'warn', () => undefined);
  writeFileSync(path.join(folder, 'statistics.db'), 'this is no database, but a text that is long enough to be read as one');
  assert.doesNotThrow(() => statistics.add({ ...coding, isRight: true, minutes: 1 }));
  assert.deepEqual(statistics.all(), []);
  assert.ok(existsSync(path.join(folder, 'statistics.db')));
});

test('a model that was downloaded once stays known', () => {
  statistics.addDownload({ repo: 'me/Small-GGUF', file: 'old.gguf', bytes: 1 });
  statistics.addDownload({ repo: 'me/Small-GGUF', file: 'new.gguf', bytes: 2 });
  assert.deepEqual(statistics.downloads(), [{ repo: 'me/Small-GGUF', file: 'new.gguf', bytes: 2 }]);
});
