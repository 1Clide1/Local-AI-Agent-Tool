import assert from 'node:assert/strict';
import { test } from 'node:test';
import { longCodingPdf } from '../src/server/longPdf.js';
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
});

test('the newest long coding result of each model is kept', () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'long-coding-'));
  const statistics = new Statistics(folder);
  statistics.addTest({ modelId: 'Small-9B', job: 'pacman', isRight: false, seconds: 10 });
  statistics.addTest({ modelId: 'Small-9B', job: 'pacman', isRight: true, seconds: 20 });
  statistics.addTest({ modelId: 'Other-4B', job: 'pacman', isRight: false, seconds: 30 });
  assert.deepEqual(statistics.latestOf('pacman').map(({ modelId, isRight, seconds }) => [modelId, isRight, seconds]), [['Other-4B', false, 30], ['Small-9B', true, 20]]);
  statistics.close();
  rmSync(folder, { recursive: true, force: true });
});
