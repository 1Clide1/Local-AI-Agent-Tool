import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knowHowFor } from '../src/server/agents/knowHow.js';

test('agents only get the knowledge that fits their goal', () => {
  assert.deepEqual(knowHowFor('Build a web app with graphs of crypto prices').titles, ['Web apps with Node.js and TypeScript', 'Graphs in the browser', 'Free sources for prices, which need no key']);
  assert.deepEqual(knowHowFor('Fix the bug in average.js'), { titles: [], text: '' });
  assert.deepEqual(knowHowFor('Show the weather of Oslo in the terminal').titles, ['Weather, which needs no key']);
});

test('it stays short, because every agent reads it', () => {
  assert.ok(knowHowFor('web app with graphs of crypto prices and the weather').text.length < 5_000);
});
