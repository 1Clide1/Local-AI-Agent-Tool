import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import type { Chat, ChatMessage } from '../src/shared/types.js';
import { applyEvent } from '../src/shared/transcript.js';
import { answerMeanwhile, filesLine, followUp, keepAnswer, needsExisting, opening } from '../src/server/agents/talk.js';

const FOLDER = path.resolve('work');
const write = (file: string, isError = false): ChatMessage => ({ role: 'assistant', parts: [{ type: 'tool', call: { id: file, name: 'Write', input: { file_path: path.join(FOLDER, file) }, result: 'ok', isError } }] });

test('says at the end which files were written, and where', () => {
  assert.equal(filesLine([write('src/a.ts'), write('src/a.ts'), write('b.ts'), write('c.ts', true)], FOLDER), `Files written in ${FOLDER}: src/a.ts, b.ts.`);
  assert.match(filesLine([], FOLDER), /No files were written/);
});

test('knows when a goal is about something that is there already', () => {
  for (const goal of ['there is a folder in my coding folder, re-write the app in react', 'Fix the tests', 'Refactor my project']) assert.equal(needsExisting(goal), true, goal);
  for (const goal of ['Build a small web app that shows the time', 'Research solar panels', 'Write a poem']) assert.equal(needsExisting(goal), false, goal);
});

test('the user always gets an answer, also when the model gives none', async () => {
  const off = { url: 'http://127.0.0.1:9', apiKey: '' };
  const facts = { goal: 'x', folder: FOLDER, messages: [] };
  const { signal } = new AbortController();
  assert.ok((await opening(off, facts, signal)).includes(FOLDER));
  assert.ok((await answerMeanwhile(off, 'is this the right folder?', facts, signal)).includes(FOLDER));
});

test('an answer stays apart from what the model writes while it works', () => {
  const message: ChatMessage = { role: 'assistant', parts: [] };
  applyEvent(message, { type: 'answer', text: 'I start now.' });
  applyEvent(message, { type: 'text', text: 'Reading' });
  applyEvent(message, { type: 'said', text: 'Use blue.' });
  assert.deepEqual(message.parts, [{ type: 'text', text: 'I start now.', isAnswer: true }, { type: 'text', text: 'Reading' }, { type: 'said', text: 'Use blue.' }]);
});

test('the result and the last question stay in the conversation', () => {
  const chat = { messages: [{ role: 'user', parts: [] }, { role: 'assistant', parts: [] }], mission: { goal: 'x', state: 'done', round: 1, note: 'Built.', followUp: 'Shall I add a dark theme?' } } as unknown as Chat;
  keepAnswer(chat);
  assert.deepEqual(chat.messages[1]?.parts, [{ type: 'text', text: 'Built.\n\nShall I add a dark theme?', isAnswer: true }]);
});

test('asks what comes next, never like an order and never word for word like before', async () => {
  const replies = ['Can you add a chart?', 'Shall I add a chart?', 'Do you want a chart as well?'];
  const server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: replies.shift() ?? 'no question' } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const llama = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, apiKey: 'x' };
  const messages: ChatMessage[] = [];
  const next = async () => {
    const text = await followUp(llama, { goal: 'Sum it up', note: 'It is 5.', messages }, AbortSignal.timeout(5_000));
    messages.push({ role: 'assistant', parts: [{ type: 'text', text, isAnswer: true }] });
    return text;
  };
  assert.equal(await next(), 'Shall I add a chart?');
  assert.equal(await next(), 'Do you want a chart as well?');
  // Without a usable answer of the model, the app still asks in changing words.
  const [third, fourth] = [await next(), await next()];
  assert.ok(third.endsWith('?') && fourth.endsWith('?') && third !== fourth);
  server.close();
});
