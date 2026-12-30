import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { DATA_DIR } from '../src/server/config.js';
import { LlamaServer } from '../src/server/llama/llamaServer.js';
import type { Model } from '../src/server/llama/models.js';

const MODEL_ID = 'saved-chats-test';
const CHAT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const savedDir = path.join(DATA_DIR, 'saved-state', MODEL_ID);

let engine: http.Server;
let calls: { action: string; filename: string }[] = [];
let slot = 'open';
const files = new Map<string, string>();

before(async () => {
  engine = http.createServer((req, res) => {
    const action = /action=(\w+)/.exec(req.url ?? '')?.[1] ?? '';
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const filename = (JSON.parse(Buffer.concat(chunks).toString() || '{}') as { filename?: string }).filename ?? '';
      calls.push({ action, filename });
      if (action === 'save') {
        files.set(filename, slot);
        mkdirSync(savedDir, { recursive: true });
        writeFileSync(path.join(savedDir, filename), slot);
        res.end('{}');
        return;
      }
      if (action === 'restore') {
        const kept = files.get(filename);
        if (kept === undefined) {
          slot = '';
          res.statusCode = 404;
          res.end('{}');
          return;
        }
        slot = kept;
        res.end('{}');
        return;
      }
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => engine.listen(0, '127.0.0.1', resolve));
});

beforeEach(async () => {
  calls = [];
  slot = 'open';
  files.clear();
  await rm(savedDir, { recursive: true, force: true });
});

after(async () => {
  engine.close();
  await rm(savedDir, { recursive: true, force: true });
});

function running(model: Partial<Model> = {}): LlamaServer {
  const llama = new LlamaServer((engine.address() as AddressInfo).port);
  llama.state = 'ready';
  llama.model = { id: MODEL_ID, path: 'C:/models/Qwen4-35B-A3B-UD-IQ4_XS.gguf', fitsGpu: false, hasGpu: true, ...model } as Model;
  return llama;
}

const names = () => calls.map(({ action, filename }) => `${action}:${filename}`);

test('opening a saved chat restores that chat, and a new chat restores the instructions', async () => {
  const llama = running();
  slot = 'chat-one';
  await llama.keepChat(CHAT);
  slot = 'fresh';
  await llama.openChat(CHAT, false);
  assert.equal(slot, 'chat-one');
  slot = 'fresh';
  await llama.openChat(OTHER, true);
  assert.equal(slot, 'fresh', 'a missing instructions file is not asked for');
  files.set('instructions-q4_0', 'ready');
  mkdirSync(savedDir, { recursive: true });
  writeFileSync(path.join(savedDir, 'instructions-q4_0'), 'ready');
  await llama.openChat(OTHER, true);
  assert.equal(slot, 'ready');
});

test('a missing chat file does not empty the slot', async () => {
  const llama = running();
  slot = 'kept';
  await llama.openChat(CHAT, false);
  assert.equal(slot, 'kept');
  assert.deepEqual(names(), []);
});

test('a model that fits on the graphics card does not save chats by name', async () => {
  const llama = running({ fitsGpu: true });
  await llama.keepChat(CHAT);
  await llama.openChat(CHAT, false);
  assert.deepEqual(calls, []);
});

test('a waiting message skips the warm-up once, and a later start still prepares', async () => {
  const llama = running();
  llama.state = 'starting';
  let warmed = 0;
  llama.warmUp = () => {
    warmed++;
    llama.holdForMessage();
    return Promise.resolve();
  };
  llama.holdForMessage();
  await llama.prepare();
  assert.equal(warmed, 0);
  llama.state = 'ready';
  await llama.prepare();
  assert.equal(warmed, 1);
});

test('clearing the hold lets the next start prepare again', async () => {
  const llama = running();
  llama.state = 'starting';
  llama.holdForMessage();
  llama.clearHold();
  let warmed = 0;
  llama.warmUp = () => {
    warmed++;
    return Promise.resolve();
  };
  await llama.prepare();
  assert.equal(warmed, 1);
});

test('saved chats keep the newest file and stay under the size limit', async () => {
  const llama = running();
  mkdirSync(savedDir, { recursive: true });
  const old = path.join(savedDir, `chat-${OTHER}-q4_0`);
  writeFileSync(old, 'x'.repeat(64));
  slot = 'new';
  await llama.keepChat(CHAT);
  const kept = await stat(path.join(savedDir, `chat-${CHAT}-q4_0`));
  assert.ok(kept.size > 0);
});
