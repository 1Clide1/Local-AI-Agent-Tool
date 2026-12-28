import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { explainQuestion } from '../src/server/agents/talk.js';
import { LlamaServer } from '../src/server/llama/llamaServer.js';
import type { Model } from '../src/server/llama/models.js';

let engine: http.Server;
let calls: string[] = [];
let canSave = true;

before(async () => {
  engine = http.createServer((req, res) => {
    calls.push(/action=(\w+)/.exec(req.url ?? '')?.[1] ?? 'question');
    if (calls.at(-1) === 'save' && !canSave) res.statusCode = 500;
    req.resume().on('end', () => setTimeout(() => res.setHeader('content-type', 'application/json').end(JSON.stringify({ choices: [{ message: { content: 'It installs a program.' } }] })), 20));
  });
  await new Promise<void>((resolve) => engine.listen(0, '127.0.0.1', resolve));
});
beforeEach(() => {
  calls = [];
  canSave = true;
});
after(() => engine.close());

function running(model: Partial<Model>): LlamaServer {
  const llama = new LlamaServer((engine.address() as AddressInfo).port);
  llama.state = 'ready';
  llama.model = { id: 'x', fitsGpu: false, hasGpu: true, ...model } as Model;
  return llama;
}
const explain = (llama: LlamaServer, asked = 'What is this?') => explainQuestion(llama, { goal: 'g', title: 't', body: 'b', asked }, AbortSignal.timeout(5_000));

test('a side question does not cost the open conversation, also with several at once', async () => {
  const llama = running({});
  assert.deepEqual(await Promise.all([explain(llama), explain(llama)]), ['It installs a program.', 'It installs a program.']);
  assert.deepEqual(calls, ['save', 'question', 'restore', 'save', 'question', 'restore']);
});

test('nothing old comes back if the conversation could not be saved', async () => {
  canSave = false;
  await explain(running({}));
  assert.deepEqual(calls, ['save', 'question']);
});

test('a failed side question still brings the conversation back, and the next one works', async () => {
  const llama = running({});
  await assert.rejects(llama.aside(() => Promise.reject(new Error('no'))), /no/);
  await explain(llama);
  assert.deepEqual(calls, ['save', 'restore', 'save', 'question', 'restore']);
});

test('a model on the graphics card has room for both', async () => {
  await explain(running({ fitsGpu: true }));
  assert.deepEqual(calls, ['question']);
});

test('a model that starts again in the middle of some work keeps the conversation', async () => {
  let warmed = 0;
  const llama = running({});
  llama.warmUp = () => {
    warmed++;
    return Promise.resolve();
  };
  assert.equal(await llama.prepare(true), false);
  assert.deepEqual([calls, warmed], [['restore'], 0]);
  // A normal start gets ready for a new chat.
  await llama.prepare();
  assert.equal(warmed, 1);
});
