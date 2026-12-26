import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { searchChats } from '../src/server/chats/chatSearch.js';
import { ruleIn } from '../src/server/memory/ruleIn.js';
import { Memory } from '../src/server/memory/memory.js';
import type { Chat } from '../src/shared/types.js';

let dir: string;
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'memory-'));
});
after(() => rm(dir, { recursive: true, force: true }));

const newFile = () => path.join(dir, `${Math.random()}.json`);
const chatWith = (id: string, ...said: string[]): Chat => ({
  id, title: `Chat ${id}`, folder: dir, updatedAt: 1, messages: said.map((text) => ({ role: 'user', parts: [{ type: 'text', text }] })),
});

test('notes stay after a restart, are not doubled, and can be forgotten', () => {
  const file = newFile();
  const memory = new Memory(file);
  assert.equal(memory.remember('Prefers short answers', 'a chat'), true);
  assert.equal(memory.remember('prefers short  answers', 'an agent'), false);
  const again = new Memory(file);
  assert.deepEqual(again.info().notes.map((n) => n.text), ['Prefers short answers']);
  again.forget(again.info().notes[0]?.id ?? '');
  assert.equal(new Memory(file).info().notes.length, 0);
});

test('never keeps passwords, keys or card numbers', () => {
  const memory = new Memory(newFile());
  for (const secret of ['My password is hunter2', 'API key: abc', 'sk-abcdefghijklmnop1234', 'Card 4111 1111 1111 1111']) assert.throws(() => memory.remember(secret, 'a chat'), /never remembered/, secret);
  memory.keepChat(chatWith('a', 'my password is hunter2', 'I like tea'));
  assert.doesNotMatch(JSON.stringify(memory.pastChats()), /hunter2/);
  assert.match(JSON.stringify(memory.pastChats()), /I like tea/);
});

test('a new conversation starts with the notes that fit it best', () => {
  const memory = new Memory(newFile());
  memory.remember('The trading project is in the folder crypto-bot', 'an agent');
  for (let i = 0; i < 30; i++) memory.remember(`Unrelated fact number ${i} about gardens and flowers`, 'a chat');
  const about = memory.about('Go on with my trading project', 300);
  assert.match(about, /crypto-bot/);
  assert.ok(about.length < 500);
  assert.equal(new Memory(newFile()).about('hello', 300), '');
});

test("the user's words from deleted chats can still be found, and the oldest make room for new ones", () => {
  const memory = new Memory(newFile());
  memory.keepChat(chatWith('b', 'Our wedding is in Lisbon in June', 'x'.repeat(5000)));
  assert.match(searchChats(memory.pastChats(), 'wedding Lisbon', 3)[0]?.text ?? '', /Lisbon in June/);
  const small = new Memory(newFile(), Date.now, 50_000);
  for (let i = 0; i < 60; i++) small.keepChat(chatWith(String(i), ...Array.from({ length: 6 }, (_, n) => `${i} ${n} ${'word '.repeat(80)}`)));
  assert.ok(small.info().bytes < 51_000, String(small.info().bytes));
  assert.ok(small.info().pastChats > 15 && small.info().pastChats < 40);
  assert.match(JSON.stringify(small.pastChats().at(-1)), /59 0 word/);
});

test('rules always apply, those of a project only there, and more of them fit into a large context', async () => {
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'rules-')), 'memory.json');
  const memory = new Memory(file);
  const [shop, blog] = [path.resolve('shop'), path.resolve('blog')];
  memory.remember('Always answer in short sentences.', 'Settings', { kind: 'rule' });
  memory.remember('Use tabs in this project.', 'a chat', { kind: 'rule', folder: shop });
  memory.remember('The user has a dog.', 'a chat');
  assert.match(memory.rules(shop, 65_536), /short sentences[\s\S]*Use tabs/);
  assert.doesNotMatch(memory.rules(blog, 65_536), /tabs|dog/);
  assert.match(memory.rules(path.join(shop, 'src'), 65_536), /tabs/);
  assert.match(memory.reminder(shop), /short sentences.*tabs/);
  assert.doesNotMatch(memory.reminder(blog), /tabs/);
  // A rule is no fact, and is not told twice.
  assert.match(memory.about('hello', 1_000), /dog/);
  assert.doesNotMatch(memory.about('hello', 1_000), /short sentences/);
  for (let i = 0; i < 30; i++) memory.remember(`Rule number ${i}: ${'keep this in mind '.repeat(12)}`, 'Settings', { kind: 'rule' });
  const [small, large] = [memory.rules(blog, 8_192), memory.rules(blog, 65_536)];
  assert.ok(small.length < 1_100 && large.length > 4 * small.length && large.length < 9_000, `${small.length} ${large.length}`);
  // Saved, and read again after a start.
  assert.equal(new Memory(file).rules(blog, 65_536), large);
  assert.throws(() => memory.remember('The password is: hunter22', 'Settings', { kind: 'rule' }), /never remembered/);
});

test('hears a rule in what the user says, and nothing else', () => {
  assert.deepEqual(ruleIn('from now on always end every answer with the word BANANA'), { text: 'Always end every answer with the word BANANA', isHere: false });
  assert.deepEqual(ruleIn('Always answer in short sentences. Now tell me about Rome.'), { text: 'Always answer in short sentences.', isHere: false });
  assert.deepEqual(ruleIn('In this project, never use semicolons.'), { text: 'Never use semicolons.', isHere: true });
  for (const text of ['Never mind', 'Why is it always raining?', 'Build a page that always shows the time', 'What is a rule of thumb', 'the lamp is always on']) assert.equal(ruleIn(text), undefined, text);
});
