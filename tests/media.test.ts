import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Model } from '../src/server/llama/models.js';
import { Engines } from '../src/server/engines.js';
import { goesOnFrom, madeMeanwhile } from '../src/server/media/createMedia.js';
import { creationName } from '../src/server/media/creations.js';
import { firstPictureSize, mediaRequest, sdxlNegative, startSeconds, type MediaModel } from '../src/server/media/mediaModels.js';
import { describeProgress } from '../src/server/media/mediaServer.js';
import { copyWithoutSound, gainFor, writeWebm } from '../src/server/media/video.js';
import { ffmpegPath } from '../src/server/config.js';
import { loadSettings } from '../src/server/config.js';
import { DEFAULT_MEDIA } from '../src/shared/media.js';
import type { ChatMessage, ModelState, Settings } from '../src/shared/types.js';

const MODEL = { id: 'chatty', maxContext: 262144, defaultContext: 131072 } as Model;

function setup(changes: Partial<Settings> = {}, model = MODEL) {
  const log: string[] = [];
  const chat = {
    state: 'ready' as ModelState,
    detail: undefined,
    model,
    contextTokens: 65536,
    start(model: Model, context: number) {
      log.push(`chat on ${model.id} ${context}`);
      this.state = 'ready';
    },
    async stop() {
      if (this.state !== 'stopped') log.push('chat off');
      this.state = 'stopped';
    },
  };
  const media = {
    state: 'stopped' as ModelState,
    detail: undefined as string | undefined,
    model: undefined as MediaModel | undefined,
    fails: false,
    start(model: MediaModel) {
      log.push(`${model} on`);
      this.model = model;
      this.state = 'starting';
      setTimeout(() => {
        if (this.state !== 'starting') return;
        this.state = this.fails ? 'error' : 'ready';
        if (this.fails) this.detail = 'out of memory';
      }, 10);
    },
    async stop() {
      if (this.state !== 'stopped') log.push(`${this.model} off`);
      this.state = 'stopped';
    },
    create: async (prompt: string) => Buffer.from(prompt),
  };
  const deleted = new Set<MediaModel>();
  const settings = { ...loadSettings(), lastModel: 'chatty', contexts: { chatty: 65536 }, ...changes };
  return { log, chat, media, engines: new Engines(chat, media, async () => [MODEL], () => settings, undefined, (model) => !deleted.has(model)), deleted };
}

const make = (engines: Engines, kind: 'image' | 'video', model: MediaModel, signal = new AbortController().signal) =>
  engines.create(kind, model, 'a cat', () => undefined, () => undefined, signal);

test('low-spec mode never loads the model again to look at a photo, because it could not see it anyway', async () => {
  const seeing = { ...MODEL, vision: 'mmproj.gguf' };
  const never = new AbortController().signal;
  const weak = setup({ lowSpec: 'on' }, seeing);
  await weak.engines.openEyes(never);
  assert.deepEqual(weak.log, []);
  const strong = setup({ lowSpec: 'off' }, seeing);
  await strong.engines.openEyes(never);
  assert.ok(strong.log.some((line) => line.startsWith('chat on chatty')));
});

test('runs one engine at a time and brings chat back the way it was', async () => {
  const { log, engines } = setup();
  await make(engines, 'image', 'image');
  assert.equal(engines.status().id, 'Z-Image Turbo');
  await make(engines, 'image', 'image');
  await engines.switchTo('chat');
  assert.deepEqual(log, ['chat off', 'image on', 'image off', 'chat on chatty 65536']);
  assert.equal(engines.status().contextTokens, 65536);
});

test('comes back to the video model used last', async () => {
  const { log, engines } = setup();
  await make(engines, 'video', 'soundVideo');
  await engines.switchTo('image');
  await engines.switchTo('video');
  assert.equal(log.at(-1), 'soundVideo on');
});

test('does not come back to a video model whose files were deleted meanwhile', async () => {
  const { log, engines, deleted } = setup();
  await make(engines, 'video', 'soundVideo');
  await engines.switchTo('chat');
  deleted.add('soundVideo');
  await engines.switchTo('video');
  assert.match(log.at(-1) ?? '', / on$/);
  assert.notEqual(log.at(-1), 'soundVideo on');
});

test('reports an engine that cannot start, and can still go back to chat', async () => {
  const { media, engines } = setup();
  media.fails = true;
  await assert.rejects(make(engines, 'image', 'image'), /could not start: out of memory/);
  assert.equal(engines.status().state, 'error');
  await engines.switchTo('chat');
  assert.equal(engines.status().state, 'ready');
});

test('stopping during a switch does not start the next engine', async () => {
  const { log, engines } = setup();
  const abort = new AbortController();
  const work = make(engines, 'image', 'image', abort.signal);
  abort.abort();
  await assert.rejects(work);
  assert.deepEqual(log, ['chat off']);
});

test('a sexual picture of a woman keeps a penis out unless the words ask for one', () => {
  assert.match(sdxlNegative('a woman showing her ass and vagina', false), /penis/);
  assert.doesNotMatch(sdxlNegative('a woman and a man, his penis visible', false), /penis/);
  assert.match(sdxlNegative('a red fox', true), /rating_explicit/);
  assert.match(sdxlNegative('she is fully nude', false), /thong/);
  assert.doesNotMatch(sdxlNegative('a woman showing her ass', false), /thong/);
});

test('a picture that starts from another one can change more when asked', () => {
  const picture = Buffer.from('a picture');
  assert.equal(mediaRequest('image', 'x', DEFAULT_MEDIA, [picture]).strength, 0.65);
  assert.equal(mediaRequest('image', 'x', DEFAULT_MEDIA, [picture], 0.9).strength, 0.9);
  assert.equal(mediaRequest('image', 'x', DEFAULT_MEDIA).strength, undefined);
});

test('the next picture of a thread keeps the words that made the one before', () => {
  assert.equal(goesOnFrom('an adult woman in a bedroom', 'she is fully nude'), 'she is fully nude. Keep the same person as before: an adult woman in a bedroom');
});

test('asks each model for sizes and lengths it supports', () => {
  assert.equal(mediaRequest('image', 'x', DEFAULT_MEDIA).width, 1024);
  for (const seconds of [3, 4, 5]) {
    const settings = { ...DEFAULT_MEDIA, video: { shape: 'tall' as const, seconds } };
    assert.equal((Number(mediaRequest('silentVideo', 'x', settings).video_frames) - 1) % 4, 0);
    const sound = mediaRequest('soundVideo', 'x', settings);
    assert.equal((Number(sound.video_frames) - 1) % 8, 0);
    assert.deepEqual([sound.width, sound.height], [512, 768]);
  }
});

test('tells the chat model what was made while it was off', () => {
  const media = (name: string) => ({ type: 'media' as const, kind: 'image' as const, name, prompt: `a ${name}` });
  const messages: ChatMessage[] = [
    { role: 'assistant', parts: [{ type: 'text', text: 'hi' }, media('old')] },
    { role: 'assistant', parts: [{ type: 'text', text: 'Making it now.' }, media('dog')] },
    { role: 'user', parts: [{ type: 'text', text: 'a cat' }] },
    { role: 'assistant', parts: [media('cat')] },
  ];
  const note = madeMeanwhile(messages);
  assert.match(note, /dog[\s\S]*cat/);
  assert.doesNotMatch(note, /old/);
  assert.equal(madeMeanwhile([{ role: 'assistant', parts: [{ type: 'text', text: 'hi' }] }]), '');
});

test('describes progress and names files safely', () => {
  assert.deepEqual(describeProgress({ progress: { stage: 'sampling', completed: 2, total: 8 } }), { text: 'Drawing, step 3 of 8', share: 0.25 });
  assert.equal(describeProgress({ progress: { stage: 'something new' } }).text, 'Preparing');
  assert.match(creationName('../../A cat: "hi"', 'png', new Date(2026, 11, 24)), /^2026-12-24-a-cat-hi-[0-9a-f]{12}\.png$/);
});

test('makes a lossless video with its length and sound, and a silent copy', { skip: !existsSync(ffmpegPath()) }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'video-'));
  const run = promisify(execFile);
  const info = async (file: string) => (await run(ffmpegPath(), ['-hide_banner', '-i', file, '-f', 'null', '-'])).stderr;
  /** One checksum over all pictures. */
  const pictures = async (file: string) => (await run(ffmpegPath(), ['-loglevel', 'error', '-i', file, '-map', '0:v', '-pix_fmt', 'yuv420p', '-f', 'md5', '-'])).stdout;
  try {
    const avi = path.join(dir, 'source.avi');
    const inputs = ['-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=8:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1'];
    await run(ffmpegPath(), ['-loglevel', 'error', ...inputs, '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p', '-c:a', 'pcm_s16le', avi]);
    const video = path.join(dir, 'video.webm');
    const silent = path.join(dir, 'silent.webm');
    await writeWebm(await readFile(avi), video);
    await copyWithoutSound(video, silent);
    assert.match(await info(video), /Duration: 00:00:01[\s\S]*Audio: opus/);
    assert.match(await info(video), /yuv420p\(tv, bt709/);
    assert.doesNotMatch(await info(silent), /Audio:/);
    assert.equal(await pictures(silent), await pictures(video));
    await assert.rejects(writeWebm(Buffer.from('not a video'), path.join(dir, 'bad.webm')));
    assert.deepEqual((await readdir(dir)).sort(), ['silent.webm', 'source.avi', 'video.webm']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a video from a photo gets a little longer, because its still beginning is cut off', () => {
  const frames = (model: MediaModel, references: Buffer[]) => mediaRequest(model, 'x', { ...DEFAULT_MEDIA, video: { shape: 'wide', seconds: 5 } }, references).video_frames;
  assert.deepEqual([frames('silentVideo', []), frames('silentVideo', [Buffer.from('x')])], [81, 97]);
  assert.deepEqual([frames('soundVideo', []), frames('soundVideo', [Buffer.from('x')])], [121, 145]);
  assert.deepEqual([startSeconds('silentVideo'), firstPictureSize('silentVideo', 'wide'), firstPictureSize('soundVideo', 'tall')], [1, [1248, 720], [768, 1152]]);
});

test('makes quiet videos louder as a whole, and never so much that they are distorted', () => {
  const measured = (mean: number, peak: number) => `mean_volume: ${mean} dB\nmax_volume: ${peak} dB`;
  assert.deepEqual([gainFor(measured(-32, -19)), gainFor(measured(-32, -8)), gainFor(measured(-15, -1)), gainFor('no sound')], [12, 6, 0, 0]);
});
