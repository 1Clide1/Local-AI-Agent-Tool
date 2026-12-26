import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tooWeakFor } from '../src/shared/requirements.js';

const weak = { lowSpec: 'auto' as const, computer: { system: 'Windows', gpuGb: 0, ramGb: 7.4, cpu: 'Ryzen' } };
const strong = { lowSpec: 'auto' as const, computer: { system: 'Windows', gpuGb: 8, ramGb: 32, cpu: 'Ryzen' } };

test('a weak computer says what it has and what would be needed', () => {
  const answer = tooWeakFor('Make a picture of a red cabin', weak) ?? '';
  assert.match(answer, /Making pictures does not work on this computer.*no graphics card of its own and 7 GB of RAM/s);
  assert.match(answer, /NVIDIA with 8 GB or more[\s\S]*32 GB[\s\S]*6 cores/);
  assert.match(tooWeakFor('create a short video of a boat', weak) ?? '', /Making videos/);
  assert.match(tooWeakFor('use three sub-agents for this', weak) ?? '', /Several agents/);
});

test('everything else is answered as usual, and a strong computer is never told this', () => {
  for (const text of ['What is a picture book?', 'Write a python script that can create an image', 'Make a website with a picture', 'Explain how video works']) assert.equal(tooWeakFor(text, weak), undefined, text);
  assert.equal(tooWeakFor('Make a picture of a red cabin', strong), undefined);
});
