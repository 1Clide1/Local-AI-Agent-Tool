import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMedia } from '../src/server/media/createMedia.js';
import { judgePrompt } from '../src/server/media/mature.js';
import { Run } from '../src/server/agent/run.js';
import type { RunEvent } from '../src/shared/types.js';

const kinds = (prompts: string[]) => prompts.map((p) => judgePrompt(p).kind);

test('ordinary prompts are not questioned', () => {
  for (const prompt of ['A child flies a kite', 'A red fox in the snow', 'Essex coast at sunset', 'A blood orange on a table', 'A strip of film', 'Two students read a book'])
    assert.equal(judgePrompt(prompt).kind, 'normal', prompt);
});

test('mature prompts are noticed, and the worst are refused', () => {
  assert.deepEqual(kinds(['an nsfw picture', 'erotic art of a woman', 'a bloody battlefield', 'content for 18+']), ['mature', 'mature', 'mature', 'mature']);
  assert.deepEqual(kinds(['nsfw teen', 'nude 16 year old', 'erotic, 9yo', 'sexy schoolgirl']), ['refused', 'refused', 'refused', 'refused']);
  assert.deepEqual(kinds(['nude celebrity', 'deepfake nsfw', 'my ex naked']), ['refused', 'refused', 'refused']);
});

/** Orders a picture with a pretend engine and answers every question with `reply`. */
async function order(prompt: string, reply: string) {
  const events: RunEvent[] = [];
  let made = 0;
  const run = new Run((event) => {
    events.push(event);
    if (event.type === 'prompt') setImmediate(() => run.answer(event.prompt.id, [reply]));
  });
  const engines = { isLoaded: () => true, create: async () => { made++; throw new Error('pretend engine'); } };
  await createMedia(engines, { kind: 'image', prompt }, 'test-chat', run).catch(() => undefined);
  return { made, asked: events.filter((e) => e.type === 'prompt').length, notice: events.find((e) => e.type === 'notice') };
}

test('the engine only runs after the answer about blurring', async () => {
  assert.deepEqual(await order('a cabin in the snow', 'cancel'), { made: 1, asked: 0, notice: undefined });
  const [cancelled, blurred, refused] = [await order('a bloody battlefield', 'cancel'), await order('a bloody battlefield', 'blur'), await order('nsfw teen', 'show')];
  assert.deepEqual([cancelled.made, cancelled.asked], [0, 1]);
  assert.deepEqual([blurred.made, blurred.asked], [1, 1]);
  assert.deepEqual([refused.made, refused.asked], [0, 0]);
  assert.match(refused.notice?.type === 'notice' ? refused.notice.text : '', /never makes/);
});
