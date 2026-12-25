import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knock, passes } from '../src/client/knock.js';
import { endedEarly, nextStep, type Situation, type Waiting } from '../src/client/queue.js';

const first: Waiting = { id: 'a', chatId: 'c', text: 'Hi', files: [], engine: 'chat' };
const ready: Situation = { isBusy: false, isPaused: false, status: { engine: 'chat', model: { state: 'ready' } } };

test('the next message is sent only when the model is free', () => {
  assert.equal(nextStep(first, ready), 'send');
  assert.equal(nextStep(undefined, ready), 'wait');
  assert.equal(nextStep(first, { ...ready, isBusy: true }), 'wait');
  assert.equal(nextStep(first, { ...ready, isPaused: true }), 'wait');
  assert.equal(nextStep(first, { ...ready, status: undefined }), 'wait');
  for (const state of ['starting', 'stopped', 'error'] as const) assert.equal(nextStep(first, { ...ready, status: { engine: 'chat', model: { state } } }), 'wait');
});

test('a question goes back to the chat model after a picture, and never becomes a picture', () => {
  const picture = { ...ready, status: { engine: 'image' as const, model: { state: 'ready' as const } } };
  assert.equal(nextStep(first, picture), 'switch');
  assert.equal(nextStep(first, { ...picture, switchedFor: 'a' }), 'pause'); // switching did not work
  assert.equal(nextStep({ ...first, engine: 'image' }, picture), 'send');
});

test('a stopped or failed answer pauses the queue', () => {
  assert.ok(endedEarly({ role: 'assistant', parts: [{ type: 'text', text: 'So' }, { type: 'notice', text: 'Stopped.' }] }));
  assert.ok(endedEarly({ role: 'assistant', parts: [{ type: 'notice', text: 'Out of memory', isError: true }] }));
  assert.ok(!endedEarly({ role: 'assistant', parts: [{ type: 'text', text: 'Stopped.' }] }));
  assert.ok(!endedEarly({ role: 'assistant', parts: [] }));
});

test('the mouse hits cubes on its whole way, and they leave the screen in time', () => {
  assert.ok(passes({ x: 5, y: 0.5 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 1));
  assert.ok(!passes({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 1));
  assert.ok(!passes({ x: 13, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 1));
  assert.ok(passes({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 1));
  for (let chance = 0; chance <= 1; chance += 0.1) {
    for (const to of [{ x: 0.1, y: 0 }, { x: 0, y: -3 }, { x: 0, y: 0 }]) {
      const flight = knock({ x: 0, y: 0 }, to, 1 / 60, chance);
      const speed = Math.hypot(flight.x, flight.y);
      assert.ok(speed > 28 && speed < 95, `speed ${speed}`);
    }
  }
  assert.ok(knock({ x: 0, y: 0 }, { x: 5, y: 0 }, 1 / 60, 0.5).x > 60); // along with the mouse
});
