import assert from 'node:assert/strict';
import { test } from 'node:test';
import { untriedCode } from '../src/server/agents/tried.js';
import type { ChatMessage } from '../src/shared/types.js';

const call = (name: string, input: object, isError = false) => ({ type: 'tool' as const, call: { id: name, name, input, result: 'ok', isError } });
const after = (...parts: ReturnType<typeof call>[]) => untriedCode([{ role: 'assistant', parts }] as ChatMessage[]);
const write = (file: string) => call('Write', { file_path: `C:\\work\\${file}` });
const run = (isError = false) => call('Bash', { command: 'node a.js' }, isError);

test('code counts as tried only when something ran after the last change', () => {
  assert.deepEqual(after(write('a.js')), ['a.js']);
  assert.deepEqual(after(write('a.js'), run()), []);
  assert.deepEqual(after(write('a.js'), run(), write('a.js')), ['a.js']);
  assert.deepEqual(after(write('a.js'), run(true)), ['a.js']);
  // Texts and data have nothing to run.
  assert.deepEqual(after(write('notes.txt'), write('people.json')), []);
});
