import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { searchChats } from '../src/server/chats/chatSearch.js';
import { ChatStore } from '../src/server/chats/chatStore.js';

const HOUR = 3_600_000;

test('a deleted chat can be restored for 48 hours, then it is gone', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'chats-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let now = 1_000 * HOUR;
  const store = new ChatStore(dir, () => now);
  const kept = await store.create('C:\\');
  const lost = await store.create('C:\\');
  await store.recycle(kept);
  await store.recycle(lost);
  assert.equal((await store.list()).length, 0);
  assert.equal(await store.get(kept.id), undefined);
  assert.equal((await store.recycled()).length, 2);
  assert.equal((await store.all()).length, 2);

  now += 47 * HOUR;
  assert.deepEqual((await store.removeExpired()).map((c) => c.id), []);
  assert.equal(await store.restore(kept.id), true);
  assert.deepEqual(await store.get(kept.id), kept);

  now += 2 * HOUR;
  assert.equal(await store.restore(lost.id), false);
  assert.deepEqual((await store.removeExpired()).map((c) => c.id), [lost.id]);
  assert.deepEqual((await store.all()).map((c) => c.id), [kept.id]);
  assert.equal(await store.restore('../../settings'), false);
});

test('finds what was said in other chats, best match first', () => {
  const chat = (title: string, text: string) => ({
    id: title, title, folder: '', updatedAt: 0, messages: [{ role: 'user' as const, parts: [{ type: 'text' as const, text }] }],
  });
  const chats = [chat('a', 'My dog is called Biscuit'), chat('b', 'The dog park is closed'), chat('c', 'What is the plan')];
  assert.deepEqual(searchChats(chats, 'what is my dog called?', 5).map((p) => p.title), ['a', 'b']);
  assert.deepEqual(searchChats(chats, 'what is the', 5), []);

  const call = (name: string, result: string) => ({ type: 'tool' as const, call: { id: name, name, input: {}, result } });
  const working = [{ ...chat('now', ''), messages: [{ role: 'assistant' as const, parts: [call('Bash', 'Error: port 5000 is busy'), call('mcp__harness__chat_search', 'busy port')] }] }];
  assert.deepEqual(searchChats(working, 'busy port', 5), []);
  assert.match(searchChats(working, 'busy port', 5, true).map((p) => p.text).join('|'), /^Bash \{\}\nError: port 5000 is busy$/);
});

test('many saves of one chat at the same moment do not get in each other\'s way', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'saves-'));
  const store = new ChatStore(folder);
  const chat = await store.create(folder);
  await Promise.all(Array.from({ length: 30 }, (_, i) => store.save({ ...chat, title: String(i) })));
  assert.equal((await store.get(chat.id))?.title, '29');
  await rm(folder, { recursive: true, force: true });
});

test('the list notices every change, although it does not read chats again that stayed the same', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'chats-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new ChatStore(dir);
  const chat = await store.create('C:\\');
  const names = async () => (await store.list()).map(({ title, isPinned }) => `${title}${isPinned ? ' pinned' : ''}`);
  assert.deepEqual(await names(), ['New chat']);
  await store.save({ ...chat, title: 'Cats' });
  assert.deepEqual(await names(), ['Cats']);
  await store.save({ ...chat, title: 'Dogs', isPinned: true });
  assert.deepEqual(await names(), ['Dogs pinned']);
  await store.recycle(chat);
  assert.deepEqual(await names(), []);
  await store.restore(chat.id);
  assert.equal((await names()).length, 1);
});
