import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knowHowFor } from '../src/server/agents/knowHow.js';

test('agents only get the knowledge that fits their goal', () => {
  assert.deepEqual(knowHowFor('Build a web app with graphs of crypto prices').titles, ['Web apps with Node.js and TypeScript', 'What makes an app good', 'Graphs in the browser', 'Free sources for prices, which need no key']);
  assert.deepEqual(knowHowFor('Fix the bug in average.js'), { titles: [], text: '' });
  assert.deepEqual(knowHowFor('Show the weather of Oslo in the terminal').titles, ['Weather, which needs no key']);
});

test('it stays short, because every agent reads it', () => {
  assert.ok(knowHowFor('web app with graphs of crypto prices and the weather').text.length < 7_000);
  assert.deepEqual(knowHowFor('Rewrite the page with shadcn').titles, ['React with Vite and Tailwind', 'shadcn/ui', 'Rewriting an app that exists']);
});

test('it says what the values of a source mean, and that a rewrite calculates like the original', () => {
  // Without this, a model showed the change of a month as the change of today, and hid the stocks that did not fit.
  const { text } = knowHowFor('Rewrite this app, which shows the stocks that rise the most');
  assert.match(text, /chartPreviousClose[^\n]*before the whole range/);
  assert.match(text, /range=7d/);
  assert.match(text, /same addresses with the same parameters/);
});

test('every library has knowledge of its own, so that nobody gets shadcn/ui who asked for something else', () => {
  const start = (goal: string) => knowHowFor(goal).titles.filter((title) => title !== 'What makes an app good');
  assert.deepEqual(start('A MERN todo app with React, Tailwind CSS and daisyUI at http://localhost:3000'), ['React with Vite and Tailwind', 'daisyUI', 'MongoDB with Mongoose']);
  assert.deepEqual(start('A web app with Next.js, Prisma, Tailwind CSS and Headless UI at http://localhost:3000'), ['Headless UI', 'Next.js', 'Prisma with SQLite']);
});
