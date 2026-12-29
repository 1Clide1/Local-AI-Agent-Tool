import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meantPath, pathsIn } from '../src/server/agent/namedPath.js';
import type { ChatMessage } from '../src/shared/types.js';

const says = (text: string): ChatMessage[] => [{ role: 'user', parts: [{ type: 'text', text }] }];

test('takes the folder that the user wrote, and not what a small model made of it', () => {
  assert.equal(meantPath('C:\\work', says('Move the model Qwen3 to the folder D:\\AI\\My Models.')), 'D:\\AI\\My Models');
  assert.equal(meantPath('D:/AI/', says('move it to D:\\AI please')), 'D:/AI/');
  // Two paths, or none: the model has to know.
  assert.equal(meantPath('D:\\b', says('move it from "C:\\a" to "D:\\b"')), 'D:\\b');
  assert.equal(meantPath('D:\\', says('move it to my other drive')), 'D:\\');
  assert.deepEqual(pathsIn('Move it to E:\\Models and then tell me'), ['E:\\Models']);
  assert.deepEqual(pathsIn('Move it to E: please'), ['E:']);
});

test('a word before a colon is no drive', () => {
  for (const text of ['Make a picture: A gothic witch in cartoon style: an adult woman with long black hair and pale skin', 'Note:/ see below', 'look at https://example.com/a and http://localhost:3000/b']) assert.deepEqual(pathsIn(text), [], text);
});
