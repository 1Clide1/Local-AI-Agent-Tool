import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile, realpath } from 'node:fs/promises';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Login } from '../src/server/access/login.js';
import { createApp } from '../src/server/app.js';
import { agentEnv } from '../src/server/agent/agent.js';
import { planContext } from '../src/server/agent/contextPlan.js';
import { startArguments } from '../src/server/openWith.js';
import { afterSummary, userMessages, workDone } from '../src/server/agent/recall.js';
import { textPart } from '../src/server/agent/tools.js';
import { CREATIONS_DIR, loadSettings } from '../src/server/config.js';
import { isLowSpec } from '../src/shared/lowSpec.js';
import { Engines } from '../src/server/engines.js';
import { addPreview } from '../src/server/media/creations.js';
import { listAllModels } from '../src/server/modelList.js';
import { MediaServer } from '../src/server/media/mediaServer.js';
import { chatFilesBytes, removeChatFiles } from '../src/server/chats/chatFiles.js';
import { ChatStore } from '../src/server/chats/chatStore.js';
import { safeName } from '../src/server/chats/uploads.js';
import { Memory } from '../src/server/memory/memory.js';
import { Library } from '../src/server/library/library.js';
import { LlamaServer } from '../src/server/llama/llamaServer.js';
import { compactAtPercent } from '../src/shared/types.js';
import type { Chat, RecycleBin, RunEvent } from '../src/shared/types.js';
import { must } from '../src/shared/must.js';

let dir: string;
let folder: string;
let server: Server;
let base: string;
let shutDowns = 0;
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
    login: new Login(path.join(dir, 'login.json')),
    memory: new Memory(path.join(dir, 'memory.json')),
    engines: new Engines(llama, new MediaServer(), async () => [], loadSettings),
    findModels: async () => [],
    shutDown: () => { shutDowns++; },
    answer: async (chat, prompt, run) => {
      chat.sessionId = 'session-1';
      run.emit({ type: 'text', text: `You said ${prompt}. ` });
      if (prompt === 'never ends') await new Promise(() => undefined);
      const choice = await run.ask('Sure?', 'body', [{ value: 'yes', label: 'Yes' }]);
      run.abort.signal.throwIfAborted();
      run.emit({ type: 'text', text: `Chose ${choice}` });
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
    buffer = lines.pop() ?? '';
    for (const line of lines) yield JSON.parse(line) as RunEvent;
  }
}

test('rejects requests that a web page could send', async () => {
  for (const url of ['/api/chats', '/API/chats', '/Api/model/stop']) {
    assert.equal((await fetch(base + url, { method: url.endsWith('stop') ? 'POST' : 'GET' })).status, 403, url);
  }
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
      assert.equal((await post(`/api/prompts/${event.prompt.id}`, { values: ['nope'] })).status, 404);
      assert.equal((await post(`/api/prompts/${event.prompt.id}`, { values: ['yes'] })).status, 204);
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
  const saved = await readChat(chat.id);
  assert.deepEqual(saved.messages[1]?.parts.at(-1), { type: 'notice', text: 'Stopped.' });
  assert.equal(saved.sessionId, 'session-1');
});

test('changing folder starts a new agent session and says so', async () => {
  const store = new ChatStore(path.join(dir, 'chats'));
  const chat = await store.create(folder);
  await store.save({ ...chat, sessionId: 's', messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }] });
  await fetch(`${base}/api/chats/${chat.id}`, { method: 'PATCH', headers, body: JSON.stringify({ folder: dir }) });
  const moved = await readChat(chat.id);
  assert.equal(moved.sessionId, undefined);
  assert.match(JSON.stringify(moved.messages.at(-1)), /cannot see the messages above/);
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
  const text = 'a'.repeat(14_001);
  assert.match(textPart(text, 1), /Part 1 of 2/);
  assert.match(textPart(text, 2), /^a\n\n\[Part 2 of 2\.\]$/);
});

test('larger contexts always hold more before they are compressed', () => {
  const sizes = [32768, 65536, 131072, 163840, 196608, 262144];
  assert.deepEqual(sizes.map(compactAtPercent), [70, 70, 75, 69, 63, 55]);
  for (let size = 32768; size < 262144; size += 16384) {
    assert.ok(planContext(size).compactAt < planContext(size + 16384).compactAt, String(size));
  }
});

test('an answer and a tool result always fit after the compression point', () => {
  for (let size = 32768; size <= 262144; size += 16384) {
    const plan = planContext(size);
    assert.ok(plan.compactAt + plan.maxOutput + plan.maxToolResult <= size, String(size));
  }
});

test('compression keeps the newest user messages word for word', () => {
  const say = (role: 'user' | 'assistant', text: string) => ({ role, parts: [{ type: 'text' as const, text }] });
  const chat = [say('user', 'The code is PELICAN'), say('assistant', 'OK'), say('user', 'Use tabs')];
  assert.match(userMessages(chat, 1000), /- The code is PELICAN\n- Use tabs$/);
  assert.doesNotMatch(userMessages(chat, 1000), /OK/);
  assert.doesNotMatch(userMessages(chat, 12), /PELICAN/);
  // The first request holds the rules, so it stays when the messages in between have to go.
  const long = ['RULE ' + 'a'.repeat(2_500) + ' END', ...Array.from({ length: 20 }, (_, i) => `step ${i} ${'b'.repeat(900)}`), 'LATEST'].map((text) => ({ role: 'user' as const, parts: [{ type: 'text' as const, text }] }));
  const kept = userMessages(long, 9_000);
  assert.match(kept, /RULE a+ END\n- step 1\d/);
  assert.match(kept, /step 19 b+\n- LATEST$/);
  assert.ok(kept.length < 9_200);
});

test('after compression the model knows what it did', () => {
  const call = (name: string, input: unknown, isError = false) => ({ type: 'tool' as const, call: { id: '1', name, input, result: '', isError } });
  const chat = [{ role: 'assistant' as const, parts: [
    call('Write', { file_path: 'a.ts' }), call('Edit', { file_path: 'b.ts' }), call('Edit', { file_path: 'a.ts' }), call('Edit', { file_path: 'c.ts' }, true),
    call('Bash', { command: 'npm test' }, true), call('Bash', { command: 'npm test' }), call('Bash', { command: 'npm run lint' }, true),
    { type: 'tool' as const, call: { id: '2', name: 'Write', input: { file_path: 'unfinished.ts' } } },
  ] }];
  assert.equal(workDone(chat), '\n\nFiles you changed in this chat, newest last:\n- b.ts (edited)\n- a.ts (written)\n\nLatest commands:\n- npm test (worked)\n- npm run lint (failed)');
  assert.equal(workDone([]), '');
  assert.match(afterSummary(chat, 1000), /this_chat/);
  // What the app told an agent at the start comes back, too, because its own summary can be empty.
  assert.match(afterSummary(chat, 1000, '\n\nWhat this app knows: range=7d'), /What this app knows: range=7d[\s\S]*this_chat/);
});

test('opens the default browser unless a known one is named', () => {
  const url = 'http://127.0.0.1:4317';
  assert.deepEqual(startArguments(url), ['/c', 'start', '', url]);
  assert.deepEqual(startArguments(url, 'Firefox'), ['/c', 'start', '', 'firefox', url]);
  assert.deepEqual(startArguments(url, 'x & calc'), ['/c', 'start', '', url]);
});

test('the recycle bin reports its size and can be emptied', async () => {
  const chat = await newChat();
  const other = await newChat();
  await fetch(`${base}/api/chats/${chat.id}`, { method: 'DELETE', headers });
  const readBin = async () => (await (await fetch(`${base}/api/recycle-bin`, { headers })).json()) as RecycleBin;
  const bin = await readBin();
  assert.deepEqual(bin.chats.map((c) => c.id), [chat.id]);
  assert.ok(bin.bytes > 0);
  assert.equal((await fetch(`${base}/api/recycle-bin`, { method: 'DELETE', headers })).status, 204);
  assert.deepEqual(await readBin(), { chats: [], bytes: 0 });
  assert.equal((await readChat(other.id)).id, other.id);
});

test('saves a picture only when the user agrees, and remembers the answer', async () => {
  const { id } = await newChat();
  const store = new ChatStore(path.join(dir, 'chats'));
  const name = await addPreview(id, 'image', 'a cat', Buffer.from('picture'));
  const saved = path.join(CREATIONS_DIR, name);
  try {
    const chat = must(await store.get(id), 'chat');
    chat.messages.push({ role: 'assistant', parts: [{ type: 'media', kind: 'image', name, prompt: 'a cat' }] });
    await store.save(chat);
    const answer = (save: boolean, file = name) => post(`/api/chats/${id}/creations/${file}`, { save });
    const remembered = async () => (await readChat(id)).messages[0]?.parts[0];

    assert.equal((await answer(false)).status, 204);
    assert.equal(existsSync(saved), false);
    assert.deepEqual(await remembered(), { type: 'media', kind: 'image', name, prompt: 'a cat', saved: false });

    assert.equal((await answer(true)).status, 204);
    assert.equal(await readFile(saved, 'utf8'), 'picture');
    assert.equal((await answer(true, 'missing.png')).status, 404);
    assert.equal((await answer(true, encodeURIComponent('../../chats/x.png'))).status, 404);

    assert.equal(await chatFilesBytes(id), 7);
    await removeChatFiles(id);
    assert.equal(await chatFilesBytes(id), 0);
    assert.equal(existsSync(saved), true);
  } finally {
    await rm(saved, { force: true });
    await removeChatFiles(id);
  }
});

test('lists models with their size and drive', async () => {
  const file = path.join(folder, 'model.gguf');
  await writeFile(file, Buffer.alloc(1024));
  const { models, drives } = await listAllModels([{ id: 'model', parts: [file], isShared: false, canUseTools: false }, { id: 'with-tools', parts: [file], isShared: false, canUseTools: true }]);
  // Agents work with tools, and weak computers have no agents.
  assert.equal(models.find((m) => m.name === 'with-tools')?.use, isLowSpec(loadSettings()) ? 'Chat' : 'Chat and Agents');
  const listed = must(models.find((m) => m.name === 'model'), 'model');
  assert.deepEqual(listed, { id: 'chat:model', name: 'model', use: 'Chat', kind: 'chat', isShared: false, sizeGb: 1024 / 1024 ** 3, drive: path.parse(folder).root, folder: await realpath(folder) });
  assert.ok(must(drives.find((d) => d.root === listed.drive), 'drive').freeGb > 0);
});

test('stopping frees the model even if the agent is slow to finish', async () => {
  const chat = await newChat();
  for await (const event of events(await post(`/api/chats/${chat.id}/messages`, { text: 'never ends' }))) {
    if (event.type === 'text') await post(`/api/chats/${chat.id}/stop`, {});
  }
  const next = await post(`/api/chats/${chat.id}/messages`, { text: 'hey' });
  assert.equal(next.status, 200);
  for await (const event of events(next)) {
    if (event.type === 'prompt') await post(`/api/chats/${chat.id}/stop`, {});
  }
});

test('the agent never inherits a real Anthropic key', () => {
  process.env.ANTHROPIC_API_KEY = 'real';
  const env = agentEnv({ url: 'http://127.0.0.1:1', apiKey: 'local' }, 65536, { thinking: false, lowSpec: 'off' });
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.ANTHROPIC_BASE_URL, 'http://127.0.0.1:1');
});

test('turns off only for the app itself', async () => {
  assert.equal((await fetch(`${base}/api/shut-down`, { method: 'POST' })).status, 403);
  assert.equal(shutDowns, 0);
  assert.equal((await post('/api/shut-down', {})).status, 202);
  assert.equal(shutDowns, 1);
});

test('refuses skills from anywhere but GitHub, and unknown ones', async () => {
  for (const url of ['/api/skills', '/api/skills/find']) {
    const response = await post(url, { link: 'https://example.com/a/b' });
    assert.equal(response.status, 400);
    assert.match(((await response.json()) as { error: string }).error, /GitHub/);
  }
  const removed = await fetch(`${base}/api/skills/${encodeURIComponent('../chats')}`, { method: 'DELETE', headers });
  assert.ok(removed.status >= 400);
  assert.ok(existsSync(path.join(dir, 'chats')));
});

test('a pinned chat stays pinned, and pinning does not count as a change', async () => {
  const chat = (await (await post('/api/chats', { folder })).json()) as { id: string; updatedAt: number };
  const pin = async (isPinned: boolean) => {
    await fetch(`${base}/api/chats/${chat.id}`, { method: 'PATCH', headers, body: JSON.stringify({ isPinned }) });
    const list = (await (await fetch(`${base}/api/chats`, { headers })).json()) as { id: string; updatedAt: number; isPinned?: true }[];
    return list.find((c) => c.id === chat.id);
  };
  const pinned = await pin(true);
  assert.deepEqual([pinned?.isPinned, pinned?.updatedAt], [true, chat.updatedAt]);
  assert.equal((await pin(false))?.isPinned, undefined);
});

test('agents go to a folder at once, prove it and ask for the next request, without loading a model', async () => {
  const post = async (url: string, body: unknown) => fetch(`${base}${url}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const said = (chat: Chat) => chat.messages.map(({ parts }) => parts.map((part) => (part.type === 'text' ? part.text : '')).join('')).at(-1) ?? '';
  const [docs, tests] = [path.resolve('docs'), path.resolve('tests')];
  const started = (await (await post('/api/agents', { goal: `go to ${docs}`, folder })).json()) as Chat;
  assert.deepEqual([started.folder, started.mission?.state], [docs, 'done']);
  assert.ok(said(started).includes(docs) && said(started).includes('SPEC.md'));
  assert.match(started.mission?.followUp ?? '', /\?$/);
  // And again, for as long as the user likes.
  assert.equal((await post(`/api/agents/${started.id}/messages`, { text: `now go to ${tests} and prove it` })).status, 202);
  const next = (await (await fetch(`${base}/api/chats/${started.id}`, { headers })).json()) as Chat;
  assert.deepEqual([next.folder, next.mission?.state, next.messages.length], [tests, 'done', 4]);
  assert.ok(said(next).includes('app.test.ts'));
  await post(`/api/agents/${started.id}/messages`, { text: 'go to the folder qzx-nowhere' });
  const lost = (await (await fetch(`${base}/api/chats/${started.id}`, { headers })).json()) as Chat;
  assert.deepEqual([lost.folder, lost.mission?.state], [tests, 'needs-you']);
});
