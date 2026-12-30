import assert from 'node:assert/strict';
import { test } from 'node:test';
import Sam from 'sam-js';
import { Speaker, installedVoices } from '../src/server/speech/speaker.js';
import { PauseWatch, SentenceReader, toSpeech, joinShort } from '../src/shared/speech.js';
import { wavSeconds } from '../src/shared/wav.js';

test('answers become text that sounds right', () => {
  assert.equal(toSpeech('## Done\n\nI fixed **two** things:\n- the `login` page\n- [the docs](https://x.example/y) 🎉'), 'Done. I fixed two things: the login page. the docs');
  assert.equal(toSpeech('Run this:\n```js\nconst a = 1;\n```\nThen see https://example.com/long/path.'), 'Run this: The code is on the screen. Then see a link');
  assert.equal(toSpeech('| a | b |\n|---|---|\n| 1 | 2 |\nThat is it.'), 'That is it.');
});

test('speaks whole sentences while the answer is still being written, and nothing twice', () => {
  const reader = new SentenceReader();
  const answer = 'Hello there. The price is 3.5 dollars. Shall I go on?';
  const spoken: string[] = [];
  for (let i = 1; i <= answer.length; i++) spoken.push(...reader.next(answer.slice(0, i), false));
  assert.deepEqual(spoken, ['Hello there.', 'The price is 3.5 dollars.']);
  assert.deepEqual(reader.next(answer, true), ['Shall I go on?']);
});

test('does not read endless answers, and cuts endless sentences', () => {
  const reader = new SentenceReader();
  const spoken = reader.next('This is a sentence. '.repeat(200), true);
  assert.equal(spoken.at(-1), 'The rest is on the screen.');
  assert.deepEqual(reader.next('This is a sentence. '.repeat(300), true), []);
  assert.ok(new SentenceReader().next('word '.repeat(280), true).every((s) => s.length <= 400));
});

test('a recording ends five seconds after the last word, but not during a short pause', () => {
  const watch = new PauseWatch();
  const hear = (loudness: number, seconds: number) => {
    let state = '';
    for (let ms = 0; ms < seconds * 1000; ms += 100) state = watch.hear(loudness, 100);
    return state;
  };
  assert.equal(hear(0.003, 8), 'listening'); // thinking first
  assert.equal(hear(0.08, 2), 'listening');
  assert.equal(hear(0.003, 4), 'listening');
  assert.equal(hear(0.08, 1), 'listening');
  assert.equal(hear(0.003, 4.9), 'listening');
  assert.equal(hear(0.003, 0.2), 'finished');
});

test('gives up when nobody speaks, also in a noisy room', () => {
  const watch = new PauseWatch();
  let state = '';
  for (let ms = 0; ms < 20_000; ms += 100) state = watch.hear(0.008, 100);
  assert.equal(state, 'nothing');
});

test('SAM speaks without a model', () => {
  const sound = new Sam().buf32('Hello, I am Sam.');
  assert.ok(sound instanceof Float32Array);
  assert.ok(sound.length > 10_000 && sound.some((s) => Math.abs(s) > 0.1));
});

test('the voice model speaks, if it is installed here', { skip: installedVoices().length === 0 && 'the voice is not installed' }, async () => {
  const speaker = new Speaker();
  const model = installedVoices()[0] ?? 'kitten';
  assert.equal(speaker.isLoaded(model), false);
  const wav = await speaker.speak('Hello, how are you?', 'female', model);
  assert.equal(speaker.isLoaded(model), true);
  const seconds = wavSeconds(wav.byteLength, 24_000);
  assert.ok(seconds > 0.7 && seconds < 5, `${seconds} s`);
});

test('a voice model that could not be loaded is tried again the next time', { skip: installedVoices().length === 0 && 'the voice is not installed' }, async () => {
  let tries = 0;
  const speaker = new Speaker(() => {
    tries++;
    return tries === 1 ? Promise.reject(new Error('out of memory')) : Promise.resolve({ generateAsync: () => Promise.resolve({ samples: new Float32Array(2400).fill(0.5), sampleRate: 24_000 }) });
  });
  const model = installedVoices()[0] ?? 'kitten';
  await assert.rejects(speaker.speak('Hello', 'female', model), /out of memory/);
  assert.equal(speaker.isLoaded(model), false);
  assert.ok((await speaker.speak('Hello', 'female', model)).byteLength > 0);
  assert.equal(tries, 2);
});

test('very short sentences are said together with the next one, so that the voice never waits', () => {
  assert.deepEqual(joinShort(['Hello!', 'This is how I sound today.', 'What shall we do now?']), ['Hello! This is how I sound today.', 'What shall we do now?']);
  assert.deepEqual(joinShort(['This one is long enough to stand alone.', 'Yes.']), ['This one is long enough to stand alone.', 'Yes.']);
});
