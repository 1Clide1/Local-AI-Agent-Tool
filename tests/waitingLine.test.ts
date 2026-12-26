import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WaitingLine } from '../src/server/agents/waitingLine.js';

function setUp() {
  const started: string[] = [];
  const paused: string[] = [];
  const state = { isFree: false };
  const line = new WaitingLine({
    isFree: () => state.isFree,
    start: async (id, text) => {
      if (id === 'deleted') return false;
      state.isFree = false;
      started.push(`${id}: ${text}`);
      return true;
    },
    fail: async () => undefined,
    pause: async (id) => {
      paused.push(id);
    },
  });
  return { line, started, paused, state };
}

test('goals start one after another, in order, and only when the model is free', async () => {
  const { line, started, state } = setUp();
  line.add('a', 'first');
  line.add('deleted', 'gone');
  line.add('b', 'second');
  await line.next();
  assert.deepEqual(started, []);
  state.isFree = true;
  await Promise.all([line.next(), line.next()]);
  assert.deepEqual([started, line.length], [['a: first'], 2]);
  state.isFree = true;
  await line.next();
  assert.deepEqual([started, line.length], [['a: first', 'b: second'], 0]);
});

test('a goal can leave the line, and stopping lets nothing else start', async () => {
  const { line, started, paused, state } = setUp();
  line.add('a', 'x');
  line.add('a', 'corrected');
  line.add('b', 'y');
  assert.equal(line.length, 2);
  assert.equal(line.leave('b'), true);
  assert.equal(line.leave('b'), false);
  await line.pauseAll();
  state.isFree = true;
  await line.next();
  assert.deepEqual([started, paused, line.length], [[], ['a'], 0]);
});

/** A line whose goals start only when the test says so. */
function slow() {
  const events: string[] = [];
  let load: (error?: Error) => void = () => undefined;
  const line = new WaitingLine({
    isFree: () => true,
    start: async (id, _text, isWanted) => {
      await new Promise<void>((resolve, reject) => (load = (error) => (error ? reject(error) : resolve())));
      if (isWanted()) events.push(`start ${id}`);
      return true;
    },
    pause: async (id) => void events.push(`pause ${id}`),
    fail: async (id, error) => void events.push(`fail ${id}: ${error.message}`),
  });
  return { line, events, load: (error?: Error) => load(error) };
}

test('a goal still counts as waiting while its model is being loaded, and can leave until then', async () => {
  const { line, events, load } = slow();
  line.add('a', 'x');
  const starting = line.next();
  assert.equal(line.has('a'), true);
  assert.equal(line.leave('a'), true);
  load();
  await starting;
  assert.deepEqual([events, line.has('a')], [[], false]);
});

test('a model that cannot be loaded ends the goal with a reason, and never the app', async () => {
  const { line, events, load } = slow();
  line.add('a', 'x');
  const starting = line.next();
  load(new Error('not enough memory'));
  await starting;
  assert.deepEqual(events, ['fail a: not enough memory']);
});

test('work that goes on comes before goals that only wait', async () => {
  const { line, started, state } = setUp();
  line.add('b', 'waits');
  line.addFirst('a', 'goes on');
  state.isFree = true;
  await line.next();
  assert.deepEqual(started, ['a: goes on']);
});
