import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HookInput } from '@anthropic-ai/claude-agent-sdk';
import { noSecondServer, ownerIn } from '../src/server/agents/oldServer.js';

const NETSTAT = `
  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:13000          0.0.0.0:0              LISTENING       11
  TCP    127.0.0.1:3000         127.0.0.1:51000        ESTABLISHED     12
  TCP    [::]:3000              [::]:0                 LISTENING       4242
`;

test('finds the program that uses a port', () => {
  assert.equal(ownerIn(NETSTAT, '3000'), '4242');
  assert.equal(ownerIn(NETSTAT, '4000'), undefined);
});

test('a server is not started while the old one still runs', async () => {
  const start = async (command: string, owner: string | undefined, goal = 'It runs at http://localhost:3000') => {
    const input = { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } } as HookInput;
    return JSON.stringify(await noSecondServer(goal, () => Promise.resolve(owner))(input, undefined, { signal: new AbortController().signal }));
  };
  assert.match(await start('npm run build && npm start &', '4242'), /deny.*4242.*3000/);
  for (const [command, owner, goal] of [['npm start', undefined], ['npm run build', '4242'], ['taskkill //PID 4242 //F; npm start', '4242'], ['PORT=3001 npm start', '4242'], ['npm start', '4242', 'Fix the bug']] as const) {
    assert.equal(await start(command, owner, goal), '{}', command);
  }
});
