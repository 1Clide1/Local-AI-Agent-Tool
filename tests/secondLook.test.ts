import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askedAtTheEnd, isWorthALook, shouldLeadOn } from '../src/server/agent/secondLook.js';
import type { MessagePart } from '../src/shared/types.js';

const text = (words: string): MessagePart => ({ type: 'text', text: words });
const tool = (result: string, isError = false): MessagePart => ({ type: 'tool', call: { id: '1', name: 'Write', input: {}, result, isError } });
const look = (...parts: MessagePart[]) => isWorthALook({ role: 'assistant', parts });

test('looks again after work, but not after talk, a refusal or a question to the user', () => {
  assert.equal(look(tool('ok'), text('I created a.txt.')), true);
  assert.equal(look(text('Paris is the capital of France.')), false);
  assert.equal(look(tool('The user did not allow this.', true), text('I left it out.')), false);
  assert.equal(look(tool('ok'), text('I found two files. Which one do you mean?')), false);
  assert.equal(look(tool('The user said no to this critical action, so it stays undone.', true), text('I left it out.')), false);
  // Looking something up is answered already, unless it was a large search. The same goes for one small text file.
  const used = (name: string, input: object = {}): MessagePart => ({ type: 'tool', call: { id: name, name, input, result: 'ok' } });
  const answer = text('The plum costs 9.');
  assert.equal(look(used('Glob'), used('Read'), answer), false);
  assert.equal(look(used('mcp__harness__web_search'), used('mcp__harness__web_fetch'), answer), false);
  assert.equal(look(...Array.from({ length: 6 }, () => used('Read')), answer), true);
  assert.equal(look(used('Read'), used('Write', { file_path: 'C:/a/sum.txt' }), answer), false);
  assert.equal(look(used('Write', { file_path: 'C:/a/sum.js' }), answer), true);
  assert.equal(look(used('Bash', { command: 'npm test' }), answer), true);
});

test('leads on to the next request, but not after small talk or a question', () => {
  const leads = (request: string, words: string) => shouldLeadOn(request, { role: 'assistant', parts: [text(words)] });
  assert.equal(leads('What is the capital of France?', 'Paris.'), true);
  assert.equal(leads('What is the capital of France?', 'Paris. Do you want to know more?'), false);
  assert.equal(leads('thanks!', 'You are welcome.'), false);
});

test('a plain yes makes sense, because the model hears what it asked', () => {
  const answer: MessagePart = { type: 'text', text: 'Shall I add a chart?', isAnswer: true };
  assert.match(askedAtTheEnd([{ role: 'assistant', parts: [text('Done.'), answer] }]), /Shall I add a chart\?/);
  assert.equal(askedAtTheEnd([{ role: 'assistant', parts: [text('Done.')] }]), '');
});
