import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/server/app.js';
import { agentEnv } from '../src/server/agent/agent.js';
import { textPart } from '../src/server/agent/tools.js';
import { ChatStore } from '../src/server/chats/chatStore.js';
import { safeName } from '../src/server/chats/uploads.js';
import { Library } from '../src/server/library/library.js';
import { LlamaServer } from '../src/server/llama/llamaServer.js';
import type { Chat, RunEvent } from '../src/shared/types.js';

let dir: string;
let folder: string;
let server: Server;
let base: string;
const headers = { 'x-harness': '1', 'content-type': 'application/json' };

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'app-'));
  folder = path.join(dir, 'project');
  await mkdir(folder);
  await mkdir(path.join(dir, 'chats'));
  await writeFile(path.join(folder, 'hello.txt'), 'hi there');
  await writeFile(path.join(dir, 'secret.txt'), 'secret');
  const llama = new LlamaServer();
  llama.state = 'ready';
  const app = createApp({
    chats: new ChatStore(path.join(dir, 'chats')),
    library: new Library(async () => [dir]),
    llama,
    answer: async (_chat, prompt, run) => {
      run.emit({ type: 'text', text: `You said ${prompt}. ` });
      const choice = await run.ask('Sure?', 'body', [{ value: 'yes', label: 'Yes' }]);
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'text', text: `Chose ${choice}` });
      return 'session-1';
    },
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const post = (url: string, body: unknown) => fetch(base + url, { method: 'POST', headers, body: JSON.stringify(body) });
const newChat = async () => (await (await post('/api/chats', { folder })).json()) as Chat;
const readChat = async (id: string) => (await (await fetch(`${base}/api/chats/${id}`, { headers })).json()) as Chat;

async function* events(response: Response): AsyncGenerator<RunEvent> {
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as RunEvent;
  }
}

test('rejects requests that a web page could send', async () => {
  assert.equal((await fetch(`${base}/api/chats`)).status, 403);
  const status = await new Promise((resolve) => {
    request(`${base}/api/chats`, { headers: { ...headers, host: 'evil.test' } }, (r) => resolve(r.statusCode)).end();
  });
  assert.equal(status, 403);
});

test('streams an answer, waits for the user, and saves the chat', async () => {
  const chat = await newChat();
  for await (const event of events(await post(`/api/chats/${chat.id}/messages`, { text: 'hey' }))) {
    if (event.type === 'prompt') {
      assert.equal((await post(`/api/chats/${chat.id}/messages`, { text: 'again' })).status, 409);
      assert.equal((await post(`/api/prompts/${event.prompt.id}`, { value: 'yes' })).status, 204);
    }
  }
  const saved = await readChat(chat.id);
  assert.equal(saved.title, 'hey');
  assert.equal(saved.sessionId, 'session-1');
  assert.deepEqual(saved.messages[1]?.parts, [{ type: 'text', text: 'You said hey. Chose yes' }]);
});

test('stopping while a question is open ends the answer', async () => {
  const chat = await newChat();
  for await (const event of events(await post(`/api/chats/${chat.id}/messages`, { text: 'hey' }))) {
    if (event.type === 'prompt') await post(`/api/chats/${chat.id}/stop`, {});
  }
  assert.deepEqual((await readChat(chat.id)).messages[1]?.parts.at(-1), { type: 'notice', text: 'Stopped.' });
});

test('file browsing stays inside the chosen folder', async () => {
  const chat = await newChat();
  const get = (route: string, p: string) =>
    fetch(`${base}/api/chats/${chat.id}/${route}?path=${encodeURIComponent(p)}`, { headers });
  const tree = (await (await get('tree', '.')).json()) as { name: string }[];
  assert.deepEqual(tree.map((e) => e.name), ['hello.txt']);
  assert.deepEqual(await (await get('preview', 'hello.txt')).json(), { text: 'hi there' });
  assert.equal((await get('preview', '../secret.txt')).ok, false);
  assert.equal((await get('tree', dir)).ok, false);
});

test('rejects a folder that does not exist', async () => {
  assert.equal((await post('/api/chats', { folder: path.join(dir, 'missing') })).status, 400);
});

test('upload names cannot escape the upload folder', () => {
  assert.equal(safeName('..\\..\\a.txt'), 'a.txt');
  assert.equal(safeName('../../etc/passwd'), 'passwd');
  assert.equal(safeName('..'), 'file');
  assert.equal(safeName('a?b*.txt'), 'a_b_.txt');
});

test('long text is split into parts', () => {
  const text = 'a'.repeat(20_001);
  assert.match(textPart(text, 1), /Part 1 of 2/);
  assert.match(textPart(text, 2), /^a\n/);
});

test('the agent never inherits a real Anthropic key', () => {
  process.env.ANTHROPIC_API_KEY = 'real';
  const env = agentEnv({ url: 'http://127.0.0.1:1', apiKey: 'local' }, { contextTokens: 65536, thinking: false });
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:1');
});
