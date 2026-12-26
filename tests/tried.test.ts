import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hardlyTried, hasTrialsLeft, untriedCode } from '../src/server/agents/tried.js';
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

test('new code has to be tried with unusual input too', () => {
  const bash = (command: string) => call('Bash', { command });
  const tried = (...parts: ReturnType<typeof call>[]) => hardlyTried([{ role: 'assistant', parts }] as ChatMessage[]);
  assert.deepEqual(tried(write('slug.js'), bash('node -e "console.log(slug(\'Hello World\'))"')), ['slug.js']);
  for (const command of ['node -e "slug(\'\')"', 'node -e "slug(\'  a b \')"', 'node -e "median([])"', 'node -e "toRoman(0)"', 'node -e "q.next(undefined)"']) assert.deepEqual(tried(write('slug.js'), bash(command)), [], command);
  // A test that the agent wrote counts as well.
  assert.deepEqual(tried(write('slug.js'), call('Write', { file_path: 'slug.test.js', content: 'assert(slug("") === "")' }), bash('node slug.test.js')), []);
  // Changing a line is no new program.
  assert.deepEqual(tried(call('Edit', { file_path: 'a.js' }), bash('node a.js')), []);
});

test('trial lines do not stay in a file that others load', () => {
  const code = 'function add(a, b) {\n  console.log(a);\n  return a + b;\n}\nmodule.exports = { add };\n';
  assert.equal(hasTrialsLeft('add.js', code), false);
  assert.equal(hasTrialsLeft('add.js', `${code}console.log(add(1, 2));\n`), true);
  assert.equal(hasTrialsLeft('add.ts', "export function add() {}\nassert.equal(add(), 1);\n"), true);
  // Programs, tests and what only runs when it is started may print.
  assert.equal(hasTrialsLeft('main.js', 'console.log("hi");\n'), false);
  assert.equal(hasTrialsLeft('add.test.js', `${code}console.log(add(1, 2));\n`), false);
  assert.equal(hasTrialsLeft('add.js', `${code}if (require.main === module) {\nconsole.log(1);\n}\n`), false);
});
