import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { hideKeys } from '../src/shared/keys.js';
import { KeyRing } from '../src/server/keys.js';
import { askForPermission } from '../src/server/agent/permissions.js';
import { Run } from '../src/server/agent/run.js';
import { TimedPass } from '../src/server/agent/timedPass.js';
import { AgentPolicy } from '../src/server/agents/policy.js';
import { DEFAULT_AGENTS } from '../src/shared/agents.js';
import type { UserPrompt } from '../src/shared/types.js';

// Put together here, so that nobody takes them for real keys.
const FAKE = ['sk', 'a1B2c3D4'.repeat(4)].join('-');
const OTHER = ['ghp', 'Z9y8X7w6'.repeat(5)].join('_');

test('a key in a message gets a name, and the rest of the message stays', () => {
  const { text, keys } = hideKeys(`Use ${FAKE} for the weather, and ${OTHER} for GitHub.`);
  assert.equal(text, 'Use [key kept out of this chat: $KEY_1] for the weather, and [key kept out of this chat: $KEY_2] for GitHub.');
  assert.deepEqual(keys, [{ name: 'KEY_1', value: FAKE }, { name: 'KEY_2', value: OTHER }]);
});

test('a key that has a name already keeps it, but never one that the app needs itself', () => {
  assert.deepEqual(hideKeys('WEATHER_API_KEY=abc123def456ghi789').keys, [{ name: 'WEATHER_API_KEY', value: 'abc123def456ghi789' }]);
  assert.deepEqual(hideKeys(`ANTHROPIC_API_KEY=${FAKE}`).keys, [{ name: 'KEY_1', value: FAKE }]);
  assert.deepEqual(hideKeys('my api key is abc123def456ghi789, please try it').keys, [{ name: 'KEY_1', value: 'abc123def456ghi789' }]);
  // The next one in the same chat gets the next name, and the same one keeps its name.
  assert.deepEqual(hideKeys(`${FAKE} ${OTHER}`, new Map([['KEY_1', FAKE]])).keys, [{ name: 'KEY_1', value: FAKE }, { name: 'KEY_2', value: OTHER }]);
});

test('ordinary messages stay as they are', () => {
  for (const text of [
    'How do I make an API key for this service?', 'The password is required, and the token is missing', 'const token = readToken(file);', 'Set MAX_TOKENS=131072 and KEY_LENGTH=32',
    'https://example.com/page?token=1', 'commit 9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c', 'What does sk-learn do?', 'The secret of a good soup is patience',
  ]) assert.deepEqual(hideKeys(text), { text, keys: [] }, text);
});

let folder: string;
beforeEach(() => (folder = mkdtempSync(path.join(os.tmpdir(), 'keys-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Agents run commands with Git's bash. Windows' own bash is WSL and cannot read a path such as C:/Users/.... */
const commandShell = (): string => {
  if (process.platform !== 'win32') return 'bash';
  return ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files\\Git\\usr\\bin\\bash.exe'].find((file) => existsSync(file)) ?? 'bash';
};

test('only commands that name a key get it, and it is never part of the command', () => {
  const ring = new KeyRing(folder);
  assert.match(ring.hide('chat', `Take ${FAKE}`), /\$KEY_1/);
  assert.deepEqual(['curl -H "X: $KEY_1" https://a.example', 'KEY_1=$KEY_1 node a.js', 'node a.js', 'printenv', 'echo KEY_12'].map((command) => ring.usedBy('chat', command)), [['KEY_1'], ['KEY_1'], [], ['KEY_1'], []]);
  assert.deepEqual(ring.usedBy('another chat', 'echo $KEY_1'), []);
  // After the app was closed, a chat still speaks of a key that nobody has any more.
  assert.deepEqual([ring.isGone('chat', 'echo $KEY_1'), ring.isGone('chat', 'echo $KEY_2'), ring.isGone('old chat', 'echo ${KEY_1}'), ring.isGone('old chat', 'echo $HOME')], [false, true, true, false]);
  const command = ring.lend('chat', 'echo "$KEY_1"');
  assert.ok(!command.includes(FAKE));
  assert.equal(execFileSync(commandShell(), ['-c', command]).toString().trim(), FAKE);
  assert.equal(ring.mask('chat', `The answer was ${FAKE}!`), 'The answer was [key]!');
});

test('the private file is gone soon after, and nothing is left from the last time', async () => {
  const ring = new KeyRing(folder, 50);
  ring.hide('chat', `it's ${FAKE}`);
  ring.lend('chat', 'echo $KEY_1');
  assert.equal(readdirSync(folder).length, 1);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(readdirSync(folder).length, 0);
  new KeyRing(folder, 60_000).lend('chat', 'echo hi');
  assert.equal(readdirSync(folder).length, 0);
});

test('every command with a key asks, also when commands are allowed and after a yes', async () => {
  const ring = new KeyRing(folder);
  ring.hide('chat', FAKE);
  const asked: UserPrompt[] = [];
  const run: Run = new Run((event) => {
    if (event.type !== 'prompt') return;
    asked.push(event.prompt);
    queueMicrotask(() => run.answer(event.prompt.id, ['allow']));
  });
  const policy = new AgentPolicy(() => ({ ...DEFAULT_AGENTS, permissions: { read: 'allow', files: 'allow', commands: 'allow', web: 'allow', browser: 'allow', media: 'allow' } }));
  const keys = { usedBy: (command: string) => ring.usedBy('chat', command), lend: (command: string) => ring.lend('chat', command), isGone: (command: string) => ring.isGone('chat', command) };
  const check = askForPermission({ run, folder, switches: { read: () => ({ web: 'ask', files: 'ask', commands: 'ask' }), change: () => undefined }, pass: new TimedPass(() => 10), outsidePass: new TimedPass(() => 10), policy, keys });
  const use = (command: string) => check('Bash', { command }, { signal: run.abort.signal } as Parameters<typeof check>[2]);
  await use('node a.js');
  assert.equal(asked.length, 0);
  for (let i = 1; i <= 2; i++) {
    const result = await use('KEY_1=$KEY_1 node a.js');
    assert.equal(asked.length, i);
    assert.match(asked.at(-1)?.warning ?? '', /\$KEY_1/);
    assert.match(result?.behavior === 'allow' ? JSON.stringify(result.updatedInput) : '', /source '.*KEY_1=\$KEY_1 node a\.js/);
  }
  assert.ok(!JSON.stringify(asked).includes(FAKE));
  const gone = await use('echo $KEY_2');
  assert.match(gone?.behavior === 'deny' ? gone.message : '', /write it again/);
});
