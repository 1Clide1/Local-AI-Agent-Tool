import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage } from '../src/shared/types.js';
import { isGivenByUser } from '../src/server/web/viewPage.js';

test('recognises a link that the user gave', () => {
  const say = (role: ChatMessage['role'], text: string): ChatMessage => ({ role, parts: [{ type: 'text', text }] });
  const url = 'https://www.example.com/guide/';
  for (const text of ['What is https://www.example.com/guide/ about?', 'see example.com/guide.', 'Read (http://example.com/guide)', 'www.Example.com/guide!']) {
    assert.ok(isGivenByUser(url, [say('user', text)]), text);
  }
  for (const text of ['example', 'https://example.com/other', 'https://example.com', 'notexample.com/guide']) {
    assert.ok(!isGivenByUser(url, [say('user', text)]), text);
  }
  assert.ok(!isGivenByUser(url, [say('user', url), say('assistant', 'ok'), say('user', 'thanks')]), 'only the latest message counts');
  assert.ok(isGivenByUser(url, [say('user', url), { role: 'assistant', parts: [] }]), 'an answer in progress does not hide it');
});
