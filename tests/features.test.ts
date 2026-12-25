import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HookInput } from '@anthropic-ai/claude-agent-sdk';
import { blockTurnedOff, type Switches } from '../src/server/agent/features.js';
import { alwaysAsk, askForPermission } from '../src/server/agent/permissions.js';
import { Run } from '../src/server/agent/run.js';
import { TimedPass } from '../src/server/agent/timedPass.js';
import type { Settings, UserPrompt } from '../src/shared/types.js';

function setup(reply: string, start: Partial<Settings['features']> = {}) {
  let features: Settings['features'] = { web: 'ask', files: 'ask', commands: 'ask', ...start };
  const switches: Switches = { read: () => features, change: (c) => (features = { ...features, ...c }) };
  const asked: UserPrompt[] = [];
  /** Each run is one reply. */
  const newReply = () => {
    const run: Run = new Run((event) => {
      if (event.type !== 'prompt') return;
      asked.push(event.prompt);
      queueMicrotask(() => run.answer(event.prompt.id, [reply]));
    });
    const check = askForPermission({ run, folder: process.cwd(), switches, pass: new TimedPass(() => 0), outsidePass: new TimedPass(() => 0) });
    return async (tool: string) =>
      (await check(tool, { query: 'x' }, { signal: run.abort.signal } as Parameters<typeof check>[2]))?.behavior;
  };
  const isBlocked = async (tool_name: string, tool_input: unknown = {}) => {
    const input = { hook_event_name: 'PreToolUse', tool_name, tool_input } as HookInput;
    const result = await blockTurnedOff(switches)(input, undefined, { signal: new AbortController().signal });
    return 'hookSpecificOutput' in result;
  };
  return { asked, newReply, isBlocked, switches };
}

const SEARCH = 'mcp__harness__web_search';
const FETCH = 'mcp__harness__web_fetch';

test('the web cannot be allowed for good', async () => {
  const { asked, newReply } = setup('allow');
  await newReply()(SEARCH);
  assert.deepEqual(asked[0]?.options.map((o) => o.value), ['allow', 'off', 'deny']);
});

test('every tool is sent to the permission question, unless it asks by itself', async () => {
  const decide = async (tool_name: string) => {
    const result = await alwaysAsk({ hook_event_name: 'PreToolUse', tool_name, tool_input: {} } as HookInput, undefined, { signal: new AbortController().signal });
    return JSON.stringify(result);
  };
  for (const tool of ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash', 'Skill', SEARCH, FETCH, 'mcp__harness__library_search', 'mcp__harness__library_read', 'mcp__harness__chat_search']) {
    assert.match(await decide(tool), /"permissionDecision":"ask"/, tool);
  }
  assert.equal(await decide('mcp__harness__model_delete'), '{}');
});

test('refusing the web counts for the whole reply, allowing it once does not', async () => {
  for (const [reply, behavior, questions] of [['allow', 'allow', 2], ['deny', 'deny', 1]] as const) {
    const { asked, newReply, switches } = setup(reply);
    const use = newReply();
    assert.equal(await use(SEARCH), behavior);
    assert.equal(await use(FETCH), behavior);
    assert.equal(asked.length, questions);
    await newReply()(SEARCH);
    assert.equal(asked.length, questions + 1);
    assert.equal(switches.read().web, 'ask');
  }
});

test('turning the web off from the question blocks every web tool', async () => {
  const { newReply, isBlocked } = setup('off');
  assert.equal(await isBlocked('mcp__harness__web_scrape'), false);
  assert.equal(await newReply()(SEARCH), 'deny');
  assert.equal(await isBlocked('mcp__harness__web_scrape'), true);
  assert.equal(await isBlocked('mcp__harness__image_save'), true);
  assert.equal(await isBlocked('Bash', { command: 'curl https://site.test' }), true);
  assert.equal(await isBlocked('Bash', { command: 'npm test' }), false);
  assert.equal(await isBlocked('mcp__harness__library_search'), false);
});

test('files and commands can be turned off separately', async () => {
  const { isBlocked } = setup('allow', { files: 'off', commands: 'off' });
  assert.equal(await isBlocked('Write'), true);
  assert.equal(await isBlocked('Bash', { command: 'ls' }), true);
  assert.equal(await isBlocked('Read'), false);
});
