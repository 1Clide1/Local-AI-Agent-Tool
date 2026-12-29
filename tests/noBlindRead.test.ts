import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HookInput } from '@anthropic-ai/claude-agent-sdk';
import { noBlindRead } from '../src/server/agent/noBlindRead.js';

test('a model without eyes never opens a picture, which would break off its answer', async () => {
  const read = async (file: string, canSee: boolean, tool = 'Read') =>
    JSON.stringify(await noBlindRead(() => canSee)({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { file_path: file } } as unknown as HookInput, undefined, { signal: new AbortController().signal }));
  assert.match(await read('C:/a/docs/screenshot.jpg', false), /deny.*cannot see pictures/);
  assert.match(await read('a/B.PNG', false), /deny/);
  assert.equal(await read('C:/a/docs/screenshot.jpg', true), '{}');
  assert.equal(await read('C:/a/icon.svg', false), '{}', 'this is text');
  assert.equal(await read('C:/a/png.ts', false), '{}');
  assert.equal(await read('C:/a/new.png', false, 'Write'), '{}');
});
