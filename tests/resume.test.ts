import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { AFTER_CLOSE, takeInterrupted } from '../src/server/agents/resume.js';
import { ChatStore } from '../src/server/chats/chatStore.js';
import type { Mission } from '../src/shared/agents.js';
import type { ChatMessage } from '../src/shared/types.js';

test('goals that the end of the app interrupted go on, but not twice within 10 minutes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'resume-'));
  try {
    const start = 1_000_000_000;
    let time = 0;
    const chats = new ChatStore(dir, () => ++time);
    const said: ChatMessage[] = [{ role: 'user', parts: [{ type: 'text', text: 'Build it' }] }];
    const add = async (mission: Partial<Mission>, messages: ChatMessage[] = []) => {
      const chat = Object.assign(await chats.create(dir), { mission: { goal: 'Build it', state: 'working' as const, round: 0, aliveAt: start - 60_000, ...mission }, messages });
      await chats.save(chat);
      return chat.id;
    };
    const waiting = await add({ state: 'waiting', waitsWith: 'Use blue' }, said);
    const fresh = await add({ state: 'waiting' });
    const working = await add({ round: 2 }, said);
    // Interrupted by an older version of the app, and long ago.
    await add({ aliveAt: undefined }, said);
    await add({ aliveAt: start - 90_000_000 }, said);
    for (const state of ['paused', 'done', 'needs-you'] as const) await add({ state }, said);
    await add({ isTest: true }, said);
    assert.deepEqual(await takeInterrupted(chats, start), [{ id: working, text: AFTER_CLOSE }, { id: waiting, text: 'Use blue' }, { id: fresh, text: 'Build it' }]);
    assert.equal((await chats.get(working))?.mission?.state, 'waiting');
    // The computer crashed again right away.
    assert.deepEqual(await takeInterrupted(chats, start + 60_000), []);
    // An hour later it is no crash that repeats itself.
    assert.equal((await takeInterrupted(chats, start + 3_600_000)).length, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
