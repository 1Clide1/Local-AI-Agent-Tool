import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyticsPdf, longCodingPdf } from '../src/server/longPdf.js';
import { Statistics } from '../src/server/statistics.js';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('the PDF of the long coding session names every model and its result', () => {
  const pdf = longCodingPdf([{ modelId: 'Qwen3.5-4B', isRight: true, seconds: 1200, at: '2026-12-30T12:00:00.000Z' }]).toString('latin1');
  assert.match(pdf, /^%PDF-1.4/);
  assert.match(pdf, /Qwen3.5-4B/);
  assert.match(pdf, /right/);
  assert.match(longCodingPdf([]).toString('latin1'), /No model has finished/);
  assert.match(pdf, / re f/);
});

test('the analytics PDF draws bars for the numbers of this computer', () => {
  const pdf = analyticsPdf({
    loads: [], days: [{ day: '2026-12-30', section: 'chat', requests: 3, tokensWritten: 40, tokensRead: 10, tokensReused: 5 }],
    models: [{ modelId: 'Small-9B', section: 'chat', requests: 3, tokensWritten: 40, tokensRead: 10, tokensReused: 5 }],
    compressions: [], samples: [], memory: { isOn: true, notes: 0, rules: 0, chats: 0, agents: 0, kilobytes: 1 },
    longCoding: [{ modelId: 'Small-9B', isRight: false, seconds: 120, at: '2026-12-30T12:00:00.000Z' }],
  }).toString('latin1');
  assert.match(pdf, /^%PDF-1.4/);
  assert.match(pdf, /Small-9B/);
  assert.match(pdf, / re f/);
});

test('the newest long coding result of each model is kept', () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'long-coding-'));
  const statistics = new Statistics(folder);
  statistics.addTest({ modelId: 'Small-9B', job: 'pacman', isRight: false, seconds: 10 });
  statistics.addTest({ modelId: 'Small-9B', job: 'pacman', isRight: true, seconds: 20 });
  statistics.addTest({ modelId: 'Other-4B', job: 'pacman', isRight: false, seconds: 30 });
  assert.deepEqual(statistics.latestOf('pacman').map(({ modelId, isRight, seconds }) => [modelId, isRight, seconds]), [['Other-4B', false, 30], ['Small-9B', true, 20]]);
  // It is no part of the score for the small jobs, which decides what the model is trusted with.
  statistics.addTest({ modelId: 'Small-9B', job: 'price', isRight: true, seconds: 5 });
  statistics.addTest({ modelId: 'Small-9B', job: 'pacman', isRight: false, seconds: 30 });
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 1, of: 1 });
  statistics.close();
  rmSync(folder, { recursive: true, force: true });
});
