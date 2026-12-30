import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMedia, type Blur } from '../src/server/media/createMedia.js';
import { isSexualPrompt, judgePrompt } from '../src/server/media/mature.js';
import { Run } from '../src/server/agent/run.js';
import type { RunEvent } from '../src/shared/types.js';

const kinds = (prompts: string[]) => prompts.map((p) => judgePrompt(p).kind);

test('ordinary prompts are not questioned', () => {
  for (const prompt of ['A child flies a kite', 'A red fox in the snow', 'Essex coast at sunset', 'A blood orange on a table', 'A strip of film', 'Two students read a book'])
    assert.equal(judgePrompt(prompt).kind, 'normal', prompt);
});

test('slang counts too, from the first message on, and harmless words with the same letters do not', () => {
  assert.deepEqual(kinds(['a woman with a big ass', 'Pussy', 'her PUSSY, close up', 'boobs', 'a seductive pose']), ['mature', 'mature', 'mature', 'mature', 'mature']);
  assert.deepEqual(kinds(['pussy, teen', 'schoolgirl ass', 'ass of a famous actress']), ['refused', 'refused', 'refused']);
  assert.deepEqual(kinds(['a glass of water in the grass', 'a badass robot', 'a bad-ass biker', 'a vase of pussy willow', 'a pussycat on a sofa', 'a class photo', 'a cumulus cloud', 'titanium']), Array(8).fill('normal'));
});

test('sexual words are recognised apart from violence', () => {
  assert.equal(isSexualPrompt('a naked woman'), true);
  assert.equal(isSexualPrompt('a bloody battlefield'), false);
  assert.equal(isSexualPrompt('a red fox'), false);
});

test('mature prompts are noticed, and the worst are refused', () => {
  assert.deepEqual(kinds(['an nsfw picture', 'erotic art of a woman', 'a bloody battlefield', 'content for 18+']), ['mature', 'mature', 'mature', 'mature']);
  assert.deepEqual(kinds(['nsfw teen', 'nude 16 year old', 'erotic, 9yo', 'sexy schoolgirl']), ['refused', 'refused', 'refused', 'refused']);
  assert.deepEqual(kinds(['nude celebrity', 'deepfake nsfw', 'my ex naked']), ['refused', 'refused', 'refused']);
});

/** Orders a picture with a pretend engine and answers every question with `reply`. */
async function order(prompt: string, reply: string, saved: Blur['saved'] = 'ask') {
  let kept: string | undefined;
  const events: RunEvent[] = [];
  let made = 0;
  const run = new Run((event) => {
    events.push(event);
    if (event.type === 'prompt') setImmediate(() => run.answer(event.prompt.id, [reply]));
  });
  const engines = { isLoaded: () => true, create: async () => { made++; throw new Error('pretend engine'); } };
  await createMedia(engines, { kind: 'image', prompt }, 'test-chat', run, { saved, save: (choice) => (kept = choice) }).catch(() => undefined);
  return { made, kept, asked: events.filter((e) => e.type === 'prompt').length, notice: events.find((e) => e.type === 'notice') };
}

test('the engine only runs after the answer about blurring', async () => {
  assert.deepEqual(await order('a cabin in the snow', 'cancel'), { made: 1, kept: undefined, asked: 0, notice: undefined });
  const [cancelled, blurred, refused] = [await order('a bloody battlefield', 'cancel'), await order('a bloody battlefield', 'blur'), await order('nsfw teen', 'show')];
  assert.deepEqual([cancelled.made, cancelled.asked], [0, 1]);
  assert.deepEqual([blurred.made, blurred.asked], [1, 1]);
  assert.deepEqual([refused.made, refused.asked], [0, 0]);
  assert.match(refused.notice?.type === 'notice' ? refused.notice.text : '', /never makes/);
});

test('the question about blurring comes once, and the answer is kept', async () => {
  const [blur, show, cancel] = [await order('nsfw', 'blur'), await order('nsfw', 'show'), await order('nsfw', 'cancel')];
  assert.deepEqual([blur.kept, show.kept, cancel.kept], ['on', 'off', undefined]);
  for (const saved of ['on', 'off'] as const) {
    const later = await order('nsfw', 'cancel', saved);
    assert.deepEqual([later.asked, later.made], [0, 1]);
    const never = await order('nsfw teen', 'show', saved);
    assert.deepEqual([never.asked, never.made], [0, 0]);
  }
});
