import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbersNote, shortNumbersIn } from '../src/shared/shortNumbers.js';

const read = (text: string) => shortNumbersIn(text).map(({ short, full }) => `${short}=${full}`).join(' ');

test('10k means ten thousand', () => {
  assert.equal(read('if I put 10k in and take 2.5K out'), '10k=10,000 2.5K=2,500');
  assert.equal(read('I have $10k and €1.2m'), '10k=10,000 1.2m=1,200,000');
  assert.equal(read('3 mil views, 2bn people, 5m users'), '3 mil=3,000,000 2bn=2,000,000,000 5m=5,000,000');
  assert.equal(read('about 1.234k steps'), '1.234k=1,234');
  assert.equal(numbersNote('Split 10k by 4'), '\n\n(Numbers in this message: 10k = 10,000.)');
});

test('other things that look like it stay as they are', () => {
  for (const text of ['I ran a 10K run', 'a 10k race on Sunday', 'which 4K monitor is good', 'make the video in 8k', '18k gold', '5 m of cable', 'a 7b model', '10 km', 'key-10k', 'version 2.10k3', 'ok', 'Qwen 9B']) assert.equal(read(text), '', text);
  assert.equal(numbersNote('hello'), '');
});
