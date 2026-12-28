import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { relay } from '../src/server/agent/agent.js';
import { noCircles } from '../src/server/agent/noRepeats.js';
import { LONG_INPUT, repeatsItself } from '../src/server/agent/repetition.js';
import { Run } from '../src/server/agent/run.js';
import { fits, sharesOf } from '../src/server/agents/helpers.js';

test('notices a model that is stuck, and leaves ordinary long texts alone', () => {
  assert.ok(repeatsItself('Let me check the file again to be sure that everything is right. '.repeat(120)));
  assert.ok(repeatsItself('-'.repeat(7000)));
  assert.ok(!repeatsItself(Array.from({ length: 300 }, (_, i) => `Entry ${i}: the harbor lists ${i * 37} visits.`).join('\n')));
  assert.ok(!repeatsItself('I will not talk in class. '.repeat(50)));
  assert.ok(!repeatsItself(Array.from({ length: 200 }, (_, i) => `INSERT INTO harbors (id, name, country, visits, repairs, opened) VALUES (${i}, 'Harbor ${i * 7}', 'NO', ${i * 31}, ${i % 9}, '19${i % 90}');`).join('\n')));
  assert.ok(!repeatsItself(`| a | b |\n${'-'.repeat(80)}\n`.repeat(3)));
});

test('the same few signs again and again are noticed long before the model runs out of room', () => {
  // From a real session: a model filled the icon of a page with one emoji until its answer was full, which took four minutes.
  const icon = `<link rel="icon" href="data:image/svg+xml,%3Csvg%3E${'%F0%9F%93%B1'.repeat(300)}`;
  assert.ok(repeatsItself(icon, LONG_INPUT));
  assert.ok(!repeatsItself(icon.slice(0, 2_500), LONG_INPUT));
  assert.ok(!repeatsItself(`${'-'.repeat(120)}\n| name | value |\n`.repeat(40), LONG_INPUT));
});

test('a capable model is told when it goes in circles, but may repeat a test after a change', async () => {
  const guard = noCircles();
  const signal = new AbortController().signal;
  const isRefused = async (tool: string, input: Record<string, unknown>) => {
    const answer = await guard({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id: 'a', session_id: 's', transcript_path: '', cwd: '' }, 'a', { signal });
    return JSON.stringify(answer).includes('"deny"');
  };
  const test = { command: 'npm test' };
  const seen: boolean[] = [];
  for (let i = 0; i < 4; i++) seen.push(await isRefused('Bash', test));
  assert.deepEqual(seen, [false, false, false, true]);
  assert.equal(await isRefused('Edit', { file_path: 'a.ts', old_string: 'x', new_string: 'y' }), false);
  assert.equal(await isRefused('Bash', test), false);
  // Read, test, read, test and so on is a circle too.
  const pattern: boolean[] = [];
  for (let i = 0; i < 8; i++) pattern.push(await (i % 2 ? isRefused('Read', { file_path: 'a.ts' }) : isRefused('Bash', { command: 'node a.js' })));
  assert.equal(pattern.at(-1), true);
  assert.equal(pattern.slice(0, 7).includes(true), false);
});

test('writing the same file again and again ends the round', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'circle-'));
  try {
    const file = path.join(dir, 'stablecoins.ts');
    writeFileSync(file, 'export const A = 1;');
    let stuck = 0;
    const guard = noCircles(() => stuck++);
    const call = async (tool: string, input: Record<string, unknown>) => JSON.stringify(await guard({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id: 'a', session_id: 's', transcript_path: '', cwd: '' }, 'a', { signal: new AbortController().signal }));
    // Reading in between does not hide it.
    for (let i = 0; i < 4; i++) {
      assert.match(await call('Write', { file_path: file, content: 'export const A = 1;' }), /already contains exactly this/);
      if (i < 2) await call('Read', { file_path: file });
    }
    assert.equal(stuck, 1);
    assert.equal(await call('Write', { file_path: file, content: 'export const A = 2;' }), '{}');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a round ends with the first report, however often the model wants to repeat it', async () => {
  let reports = 0;
  let isClosed = false;
  async function* agent(): AsyncGenerator<SDKMessage> {
    try {
      for (;;) {
        reports++;
        yield { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'Noted.' }] } } as SDKMessage;
      }
    } finally {
      isClosed = true;
    }
  }
  await relay(agent(), new Run(() => undefined), () => undefined, undefined, () => true);
  assert.deepEqual([reports, isClosed], [1, true]);
});

test('sub-agents share the memory for conversations, but none gets too little', () => {
  // The main agent gets nearly everything, because it reads whole projects.
  assert.deepEqual([sharesOf(131072, 3), sharesOf(65536, 2)], [{ main: 114688, helper: 21845 }, { main: 49152, helper: 16384 }]);
  // While its conversation is short, several work at once. Later there is only room for fewer.
  assert.deepEqual([0, 1, 2].map((working) => fits(65536, 12_000, working, 3)), [true, true, true]);
  assert.deepEqual([0, 1, 2].map((working) => fits(65536, 30_000, working, 3)), [true, true, false]);
  assert.equal(fits(65536, 45_000, 1, 3), false);
});
