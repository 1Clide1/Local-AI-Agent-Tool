import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goOnPrompt, isUnfinished, settle, unfinishedRequest, wantsToGoOn, writtenSoFar } from '../src/shared/goOn.js';
import type { Chat, ChatMessage } from '../src/shared/types.js';

const user = (text: string): ChatMessage => ({ role: 'user', parts: [{ type: 'text', text }] });
const reply = (...parts: ChatMessage['parts']): ChatMessage => ({ role: 'assistant', parts });
const HALF = { type: 'text' as const, text: 'The first part is' };

test('an answer can go on after a stop, an error, or when the app was closed', () => {
  assert.equal(isUnfinished([user('Write a story'), reply(HALF, { type: 'notice', text: 'Stopped.' })]), true);
  assert.equal(isUnfinished([user('Write a story'), reply({ type: 'notice', text: 'Out of memory', isError: true })]), true);
  // Nothing was answered yet.
  assert.equal(isUnfinished([user('Write a story')]), true);
  assert.equal(isUnfinished([user('Write a story'), reply({ type: 'text', text: 'The end.' })]), false);
  assert.equal(isUnfinished([]), false);
});

test('an answer that was being written when the PC crashed is marked at the next look', () => {
  const chat = { id: 'a', title: '', folder: '', updatedAt: 0, isAnswering: true, messages: [user('Write a story'), reply(HALF)] } satisfies Chat;
  settle(chat);
  assert.deepEqual([isUnfinished(chat.messages), 'isAnswering' in chat && chat.isAnswering], [true, undefined]);
  assert.match(JSON.stringify(chat.messages.at(-1)), /The first part is[\s\S]*was closed/);
});

test('only words that mean nothing else count as going on', () => {
  for (const text of ['Continue', 'continue.', 'Go on!', 'please carry on', 'keep going', 'resume']) assert.equal(wantsToGoOn(text), true, text);
  for (const text of ['Continue with chapter 2', 'How do I resume a download?', 'go on a trip with me', '']) assert.equal(wantsToGoOn(text), false, text);
});

test('it goes on with the real request, also after several stops', () => {
  const stopped = reply({ type: 'notice', text: 'Stopped.' });
  const messages = [user('Hello'), reply(HALF), user('Write a story'), stopped, user('Continue'), stopped];
  assert.deepEqual(unfinishedRequest(messages), user('Write a story'));
  // The engine forgets a half-written answer, so the model gets it back, also after several stops.
  const more = reply({ type: 'text', text: ' about a lamp' }, { type: 'notice', text: 'Stopped.' });
  assert.equal(writtenSoFar([user('Hello'), reply({ type: 'text', text: 'Hi!' }), user('Write a story'), reply(HALF, { type: 'notice', text: 'Stopped.' }), user('Continue'), more]), 'The first part is about a lamp');
  assert.match(goOnPrompt('Write a story', 'The first part is'), /Write a story[\s\S]*The first part is[\s\S]*only what comes next/);
  assert.match(goOnPrompt('Write a story', ''), /start now/);
});
