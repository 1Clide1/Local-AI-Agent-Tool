import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { RunEvent, Settings, UserPrompt } from '../src/shared/types.js';
import { featuresOf } from '../src/server/agent/features.js';
import { MORE_TOOLS, PREFIX, ToolUse, realCall } from '../src/server/agent/moreTools.js';
import { alwaysAsk, askForPermission } from '../src/server/agent/permissions.js';
import { noRepeats } from '../src/server/agent/noRepeats.js';
import { plainRead } from '../src/server/agent/plainRead.js';
import { toolHint } from '../src/server/agent/toolHint.js';
import { Run } from '../src/server/agent/run.js';
import { TimedPass } from '../src/server/agent/timedPass.js';
import { isLowSpec, isWeak } from '../src/shared/lowSpec.js';

const MORE = PREFIX + MORE_TOOLS;
let dir: string;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'tools-')); });
after(() => rm(dir, { recursive: true, force: true }));

test('looks through the bundle at the tool that is really used', () => {
  const real = { tool: `${PREFIX}image_search`, input: { query: 'cats' } };
  assert.deepEqual(realCall(MORE, { name: 'image_search', input: { query: 'cats' } }), real);
  assert.deepEqual(realCall(MORE, { name: 'image_search', input: '{"query":"cats"}' }), real);
  assert.deepEqual(realCall('Read', { file_path: 'a' }), { tool: 'Read', input: { file_path: 'a' } });
  assert.equal(realCall(MORE, 'nonsense').tool, MORE);
  assert.deepEqual(featuresOf(real.tool, real.input), ['web']);
});

/** Asks for one tool call and refuses every question. */
async function refuse(tool: string, input: Record<string, unknown>) {
  const asked: UserPrompt[] = [];
  const run: Run = new Run((event: RunEvent) => {
    if (event.type !== 'prompt') return;
    asked.push(event.prompt);
    setImmediate(() => run.answer(event.prompt.id, ['deny']));
  });
  const features: Settings['features'] = { web: 'ask', files: 'ask', commands: 'ask' };
  const pass = new TimedPass(() => 0);
  const ask = askForPermission({ run, folder: dir, switches: { read: () => features, change: () => undefined }, pass, outsidePass: pass });
  const { behavior } = (await ask(tool, input, { signal: run.abort.signal, toolUseID: 't', requestId: 'r' })) ?? {};
  return { behavior, asked };
}

test('a tool in the bundle asks the same question as on its own', async () => {
  const bundled = await refuse(MORE, { name: 'chat_search', input: { query: 'x' } });
  const direct = await refuse(`${PREFIX}chat_search`, { query: 'x' });
  assert.equal(bundled.behavior, 'deny');
  assert.equal(bundled.asked[0]?.title, 'Search your other chats?');
  assert.deepEqual(bundled.asked.map(({ title, body }) => ({ title, body })), direct.asked.map(({ title, body }) => ({ title, body })));
});

test('no tool can use the bundle to get past the question', async () => {
  for (const name of ['Bash', 'Write', 'more_tools', 'unknown']) {
    const { behavior, asked } = await refuse(MORE, { name, input: {} });
    assert.deepEqual([behavior, asked.length], ['deny', 1], name);
  }
  const base = { session_id: 's', transcript_path: '', cwd: dir, hook_event_name: 'PreToolUse' as const, tool_use_id: 't' };
  const decide = (name: string) => alwaysAsk({ ...base, tool_name: MORE, tool_input: { name, input: {} } }, 't', { signal: new AbortController().signal });
  assert.deepEqual(await decide('chat_search'), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask' } });
  // This one shows its own question.
  assert.deepEqual(await decide('model_delete'), {});
});

test('offers the most used tools directly, also after a restart', async () => {
  const file = path.join(dir, 'use.json');
  const use = new ToolUse(file);
  for (const tool of ['library_read', 'image_search', 'image_search', 'library_read', 'image_search', 'image_search', 'library_read', 'chat_search']) await use.note(PREFIX + tool);
  const all = ['chat_search', 'library_read', 'image_search'];
  assert.deepEqual(await use.favourites(all, 5), ['image_search', 'library_read']);
  assert.deepEqual(await new ToolUse(file).favourites(all, 1), ['image_search']);
  // A favourite stays, also after a restart, until another tool is used clearly more.
  const later = new ToolUse(file);
  for (let i = 0; i < 3; i++) await later.note('library_read');
  assert.deepEqual(await later.favourites(all, 1), ['image_search']);
  for (let i = 0; i < 3; i++) await later.note('library_read');
  assert.deepEqual(await later.favourites(all, 1), ['library_read']);
});

test('recognises weak computers, unless the user decides', () => {
  const computer = { system: 'Windows', gpuGb: 0, ramGb: 7, cpu: 'AMD Ryzen' };
  assert.equal(isWeak(computer), true);
  assert.equal(isWeak({ gpuGb: 8, ramGb: 8 }), false);
  assert.equal(isWeak({ gpuGb: 0, ramGb: 32 }), false);
  assert.equal(isWeak({ gpuGb: 6, ramGb: 8, isShared: true }), true);
  assert.equal(isLowSpec({ lowSpec: 'auto', computer }), true);
  assert.equal(isLowSpec({ lowSpec: 'off', computer }), false);
  assert.equal(isLowSpec({ lowSpec: 'auto' }), false);
  assert.equal(isLowSpec({ lowSpec: 'on' }), true);
});

test('hands file text over without line numbers, and says if it is only a part', async () => {
  const read = async (startLine: number, numLines: number, totalLines: number) => {
    const file = { filePath: 'a.txt', content: '3\n4', startLine, numLines, totalLines };
    const input = { session_id: 's', transcript_path: '', cwd: dir, hook_event_name: 'PostToolUse' as const, tool_name: 'Read', tool_input: {}, tool_response: { type: 'text', file }, tool_use_id: 't' };
    return JSON.stringify(await plainRead(input, 't', { signal: new AbortController().signal }));
  };
  const whole = await read(1, 2, 2);
  assert.match(whole, /"source":"3\\n4"/);
  assert.doesNotMatch(whole, /Only lines/);
  assert.match(await read(1, 2, 5000), /Only lines 1 to 2 of 5000/);
  assert.match(await read(4999, 2, 5000), /Only lines 4999 to 5000 of 5000/);
});

test('names the right tool for clear requests, and stays quiet otherwise', () => {
  const direct = ['web_search', 'web_fetch', 'model_search'];
  const named = (text: string) => /tool (\w+)(?: with name "(\w+)")?/.exec(toolHint(text, direct))?.slice(1).filter(Boolean).at(-1)?.replace(PREFIX, '');
  assert.equal(named('Find me a small model that is good at math.'), 'model_search');
  assert.equal(named('Download a faster coding model'), 'model_search');
  assert.equal(named('Search my earlier chats for the word capital.'), 'chat_search');
  assert.equal(named('Find a free picture of a lighthouse on the web.'), 'image_search');
  assert.equal(named('Read https://example.com and tell me what it is for.'), 'web_fetch');
  assert.equal(named('Save https://example.com to my library'), 'web_scrape');
  assert.equal(named('Can I have a different voice?'), 'change_voice');
  assert.equal(named('Search the web: which planet has the most moons?'), 'web_search');
  for (const text of ['Fix the user model in models.py', 'What is 2 + 2?', 'Create a file named hello.txt', 'Read numbers.txt']) assert.equal(toolHint(text, direct), '', text);
  assert.match(toolHint('look in my old chats', [...direct, 'chat_search']), /tool mcp__harness__chat_search to/);
});

test('points small models to the chosen folder', async () => {
  const guard = noRepeats(dir);
  const call = async (file: string) => JSON.stringify(await guard({ session_id: 's', transcript_path: '', cwd: dir, hook_event_name: 'PreToolUse', tool_use_id: 't', tool_name: 'Write', tool_input: { file_path: file, content: file } }, 't', { signal: new AbortController().signal }));
  assert.equal(await call(path.join(dir, 'a.txt')), '{}');
  assert.match(await call(path.join(dir, '..', 'year.txt')), new RegExp(`Use this path: .*${path.basename(dir)}.{1,2}year.txt`));
});

test('refuses the same call twice, unless something was changed in between', async () => {
  const guard = noRepeats();
  const isRefused = async (tool: string, input: unknown) => {
    const base = { session_id: 's', transcript_path: '', cwd: dir, hook_event_name: 'PreToolUse' as const, tool_use_id: 't' };
    return JSON.stringify(await guard({ ...base, tool_name: tool, tool_input: input }, 't', { signal: new AbortController().signal })).includes('deny');
  };
  const read = { file_path: 'a' };
  assert.equal(await isRefused('Read', read), false);
  assert.equal(await isRefused('Read', { file_path: 'b' }), false);
  assert.equal(await isRefused('Read', read), true);
  assert.equal(await isRefused('Edit', read), false);
  assert.equal(await isRefused('Read', read), false);
  assert.equal(await isRefused('Edit', read), true);
  assert.equal(await isRefused('Write', { file_path: 'a', content: 'x' }), false);
  assert.equal(await isRefused('Write', { file_path: 'a', content: 'x' }), true);
  assert.equal(await isRefused('Bash', { command: 'node a.js', description: 'one' }), false);
  assert.equal(await isRefused('Bash', { command: 'node a.js', description: 'two' }), true);
  assert.equal(await isRefused('Write', { file_path: 'a', content: 'x' }), false);
  // Going in circles between commands does not help either.
  for (const refused of [false, false, true]) {
    assert.equal(await isRefused('Bash', { command: 'pwd' }), refused);
    assert.equal(await isRefused('Bash', { command: 'ls' }), refused);
  }
  assert.equal(await isRefused('Write', { file_path: 'b', content: 'y' }), false);
  assert.equal(await isRefused('Bash', { command: 'pwd' }), false);
  // Websites are for the web tools, but programs on this computer may be tried out.
  assert.equal(await isRefused('Bash', { command: 'curl -s https://example.com | grep x' }), true);
  assert.equal(await isRefused('Bash', { command: 'curl http://localhost:3000' }), false);
  assert.equal(await isRefused(MORE, { name: 'chat_search', input: { query: 'x' } }), false);
  assert.equal(await isRefused(`${PREFIX}chat_search`, { query: 'x' }), true);
});
