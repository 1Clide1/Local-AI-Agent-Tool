import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Run } from '../src/server/agent/run.js';
import { PREVIEWS_DIR, UPLOADS_DIR } from '../src/server/config.js';
import { createMedia, leftOut, type Assistant } from '../src/server/media/createMedia.js';
import { Interpreter, planOf } from '../src/server/media/interpret.js';
import { judgePrompt } from '../src/server/media/mature.js';
import { isModelInstalled } from '../src/server/media/mediaModels.js';
import type { Model } from '../src/server/llama/models.js';
import type { ModelState, RunEvent } from '../src/shared/types.js';
import { isReadOn, kindInWords, settle } from '../src/server/media/route.js';

const MODEL = { id: 'reader' } as Model;
let server: Server;
let url: string;
/** What the pretend model answers next, and what it was asked. */
let replies: unknown[] = [];
const wishes: string[] = [];
let stops = 0;

before(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += String(chunk))).on('end', () => {
      wishes.push((JSON.parse(body) as { messages: { content: string }[] }).messages.at(-1)?.content ?? '');
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies.shift()) } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => void server.close());

function reader(): Interpreter {
  const engine = { state: 'stopped' as ModelState, url, apiKey: 'x', start: () => (engine.state = 'ready'), stop: async () => { stops++; engine.state = 'stopped'; } };
  return new Interpreter(engine, () => MODEL);
}

async function order(prompt: string, assistant: Assistant, reply: (title: string, options: string[]) => string[], works = false, kind: 'image' | 'video' = 'image') {
  const made: string[] = [];
  const asked: string[] = [];
  const run = new Run((event: RunEvent) => {
    if (event.type !== 'prompt') return;
    asked.push(event.prompt.title);
    setImmediate(() => assert.ok(run.answer(event.prompt.id, reply(event.prompt.title, event.prompt.options.map((o) => o.value)))));
  });
  let references = 0;
  const engines = { isLoaded: () => true, create: async (...[, model, text, , , , pictures = []]: Parameters<Parameters<typeof createMedia>[0]['create']>) => { made.push(`${model}: ${text}`); references = pictures.length; if (!works) throw new Error('pretend engine'); return Buffer.from('a picture'); } };
  await createMedia(engines, { kind, prompt }, 'interpret-test', run, { saved: 'off', save: () => undefined }, assistant).catch(() => undefined);
  return { made, asked, references };
}

test('asks when something important is open, and puts the answer into the description', async () => {
  replies = [{ thoughts: '', questions: [{ question: 'Which crane?', options: ['The bird', 'The machine'] }] }, { words: 'crane: the machine', meaning: 'A machine', prompt: 'A tall crane.' }];
  const { made, asked } = await order('a crane', { interpreter: reader() }, (_title, options) => [options[1] ?? '']);
  assert.deepEqual([asked, made], [['Which crane?'], ['image: A tall crane.']]);
  assert.match(wishes.at(-1) ?? '', /a crane\n\(Which crane\? The machine\)/);
});

test('keeps the words of the user when they mean what they say, and frees the graphics card before drawing', async () => {
  replies = [{ thoughts: '', questions: [] }, { words: 'none', meaning: 'Apples', prompt: 'Three apples.' }];
  const before = stops;
  const { made } = await order('3 red apples', { interpreter: reader() }, () => []);
  assert.deepEqual([made, stops], [['image: Three apples. 3 red apples'], before + 1]);
});

test('without a usable answer, the words of the user are used', async () => {
  replies = ['nonsense'];
  assert.deepEqual((await order('a red fox', { interpreter: reader() }, () => [])).made, ['image: a red fox']);
});

test('a sexual wish keeps the words of the user, even if the reader would refuse', async () => {
  replies = [{ thoughts: '', questions: [] }, { words: 'x', meaning: 'I cannot create such a prompt.', prompt: 'I cannot create such a prompt.' }];
  assert.deepEqual((await order('a naked woman', { interpreter: reader() }, () => [])).made, ['image: a naked woman']);
});

test('a description that turns into something forbidden is not drawn', async () => {
  replies = [{ thoughts: '', questions: [] }, { words: 'x', meaning: 'x', prompt: 'a nude teen' }];
  assert.deepEqual((await order('a painting', { interpreter: reader() }, () => [])).made, []);
  assert.equal(judgePrompt('nude', true).kind, 'refused');
  assert.equal(judgePrompt('a red hat', true).kind, 'normal');
});

test('reference pictures are asked for first, and only files of this chat are read', async () => {
  const folder = path.join(UPLOADS_DIR, 'interpret-test');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'a.png'), 'picture');
  try {
    const picked = await order('red hat', { asksReference: true }, () => ['add', path.join(folder, 'a.png'), path.join(folder, '..', '..', 'login.json'), 'C:/Windows/win.ini']);
    assert.deepEqual([picked.asked, picked.made, picked.references], [['Do you have a reference picture?'], [`${isModelInstalled('reference') ? 'reference' : 'image'}: red hat`], 1]);
    let hasStopped = false;
    const never = await order('red hat', { asksReference: true, stopAsking: () => (hasStopped = true) }, () => ['never']);
    assert.deepEqual([never.made, hasStopped], [['image: red hat'], true]);
    assert.deepEqual((await order('red hat', { asksReference: true }, () => ['cancel'])).made, []);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('hears whether several subjects are together or become one', () => {
  assert.deepEqual([planOf('combine both into one new character', 2), planOf('they are morphed into one', 2), planOf('they high five in a playground', 2), planOf('both walk through a forest', 2)], ['fusion', 'fusion', 'together', 'one']);
  // One photo cannot be combined with anything.
  assert.equal(planOf('a mixed salad', 1), 'one');
});

test('the reader only stays on the graphics card if it also describes the picture', () => {
  assert.deepEqual([isReadOn({ kind: 'image' }, true), isReadOn({ kind: 'video' }, true), isReadOn({ kind: 'chat' }, true), isReadOn(undefined, true)], [true, true, false, false]);
  assert.deepEqual([isReadOn({ kind: 'image' }, false), isReadOn({ kind: 'video' }, false)], [false, false]);
});

const PICTURE_MODELS = [
  { id: 'image' as const, name: 'Z-Image Turbo', detail: '', isMature: false }, { id: 'reference' as const, name: 'FLUX.2 klein', detail: '', isMature: false },
  { id: 'hub:pony.gguf' as const, name: 'Pony', detail: '', isMature: true },
];

test('plain words for a video or a picture count more than the model that was used last', () => {
  for (const text of ['Make a video of waves rolling onto a beach at sunset', 'please create a short clip of a cat', 'I want an animation of a rocket']) assert.equal(kindInWords(text), 'video', text);
  for (const text of ['Draw a picture of a lighthouse', 'make me a logo for a bakery']) assert.equal(kindInWords(text), 'image', text);
  // Both, or neither: then the model that is chosen decides.
  for (const text of ['Make a video from this picture', 'a red bicycle in front of a bakery', 'What is a video codec?']) assert.equal(kindInWords(text), undefined, text);
});

test('a picture model that the user picked gets every description, also if the reader takes it for a wish for words', () => {
  for (const text of ['An old lighthouse on a cliff at dusk, showing its warm light', 'a woman with red hair in a green coat', 'Show me something nice']) {
    for (const read of ['text', 'picture', 'video', 'unclear'] as const) assert.equal(settle('image', read, text), 'image', `${read}: ${text}`);
  }
  // Plain questions still get an answer.
  for (const text of ['What is a lighthouse?', 'Explain how a camera works', 'please write a poem about the sea', 'Can you tell me who built it?']) assert.equal(settle('image', 'text', text), 'text', text);
  // Without a picked model, the reader decides.
  assert.deepEqual([settle(undefined, 'text', 'a red coat'), settle(undefined, 'unclear', 'a red coat')], ['text', 'unclear']);
});

test('asks which models make a picture, before the description is read', async () => {
  let choices: string[] = [];
  const pick = (values: string[]) => (_title: string, options: string[]) => { choices = options; return values; };
  replies = [];
  const one = await order('a crane in the snow', { models: PICTURE_MODELS }, pick(['reference']));
  assert.deepEqual([one.asked, choices, one.made], [['Which models should make this picture?'], ['image', 'reference', 'hub:pony.gguf'], ['reference: a crane in the snow']]);
  // In the order of the ticks, each from the picture of the one before.
  const both = await order('a crane in the snow', { models: PICTURE_MODELS }, pick(['reference', 'image']), true);
  await rm(path.join(PREVIEWS_DIR, 'interpret-test'), { recursive: true, force: true });
  assert.deepEqual([both.made, both.references], [['reference: a crane in the snow', 'image: a crane in the snow'], 1]);
  assert.deepEqual((await order('a crane in the snow', { models: PICTURE_MODELS }, pick([]))).made, []);
  // A model for adults that takes part does not make innocent words 18+.
  const mixed = await order('a crane in the snow', { models: PICTURE_MODELS }, pick(['hub:pony.gguf', 'image']), true);
  await rm(path.join(PREVIEWS_DIR, 'interpret-test'), { recursive: true, force: true });
  assert.equal(mixed.made.length, 2);
  // Sexual words may also go through more than one model, in the order of the ticks, when the wish is words alone.
  const sexual = await order('a naked woman', { models: PICTURE_MODELS }, pick(['hub:pony.gguf', 'image']), true);
  await rm(path.join(PREVIEWS_DIR, 'interpret-test'), { recursive: true, force: true });
  assert.deepEqual(sexual.made, ['hub:pony.gguf: a naked woman', 'image: a naked woman']);
});

test('every video model can be chosen, also those that the user added', async () => {
  const films = [{ id: 'soundVideo' as const, name: 'Wan', detail: '', isMature: false }, { id: 'silentVideo' as const, name: 'Adult', detail: '', isMature: true }];
  let choices: string[] = [];
  const { asked, made } = await order('waves on a beach', { films }, (_title, options) => { choices = options; return ['soundVideo']; }, false, 'video');
  assert.equal(asked[0], 'Which model should make this video?');
  assert.ok(['soundVideo', 'silentVideo', 'cancel'].every((id) => choices.includes(id)));
  assert.match(made[0] ?? '', /^soundVideo: /);
  assert.deepEqual((await order('waves on a beach', { films }, () => ['cancel'], false, 'video')).made, []);
});

test('the question says why a model is missing next to a photo', () => {
  assert.equal(leftOut(PICTURE_MODELS, 0), '');
  assert.equal(leftOut(PICTURE_MODELS, 1), '');
  assert.match(leftOut(PICTURE_MODELS, 1, true), /Not offered here: Pony\. It was made for 18\+ pictures, and such a model never gets a photo together with sexual words/);
  assert.equal(leftOut(PICTURE_MODELS.slice(0, 2), 1, true), '');
});

test('a sexual model goes on from the picture this chat already made', async () => {
  const folder = path.join(PREVIEWS_DIR, 'interpret-test');
  await mkdir(folder, { recursive: true });
  const last = path.join(folder, 'last.png');
  await writeFile(last, 'picture');
  try {
    const next = await order('keep the same woman and make her look back', { last, models: PICTURE_MODELS }, (_title, options) => [options.find((id) => id === 'hub:pony.gguf') ?? options[0] ?? ''], true);
    assert.deepEqual([next.asked, next.made, next.references], [['Which models should make this picture?'], ['hub:pony.gguf: keep the same woman and make her look back'], 1]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('with one picture model, or without the setting, nothing is asked', async () => {
  for (const models of [undefined, PICTURE_MODELS.slice(0, 1)]) {
    const { asked, made } = await order('a crane in the snow', models ? { models } : {}, () => []);
    assert.deepEqual([asked, made.length], [[], 1]);
  }
});
