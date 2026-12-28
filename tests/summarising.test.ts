import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { RunEvent } from '../src/shared/types.js';
import { relay } from '../src/server/agent/agent.js';
import type { Run } from '../src/server/agent/run.js';

test('a long summary is announced once, and still shows that the model is alive', async () => {
  const events: RunEvent[] = [];
  const messages = (async function* () {
    for (let i = 0; i < 4; i++) yield await Promise.resolve({ type: 'system', subtype: 'status', status: 'compacting' } as unknown as SDKMessage);
  })();
  await relay(messages, { emit: (event: RunEvent) => events.push(event) } as unknown as Run, () => undefined);
  assert.deepEqual(events.map(({ type }) => type), ['notice', 'progress', 'progress', 'progress']);
});
