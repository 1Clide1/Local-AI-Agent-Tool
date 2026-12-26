import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TurnWatch } from '../src/server/turnWatch.js';
import { turnText } from '../src/shared/turn.js';

test('knows when the model works, asks and has finished, and only counts its own time', () => {
  let now = 0;
  const watch = new TurnWatch(() => now);
  const phaseAfter = (ms: number, act: () => void) => {
    now += ms;
    act();
    return watch.latest?.phase;
  };
  assert.equal(watch.latest, undefined);
  watch.begin('chat', 'a');
  assert.equal(phaseAfter(0, () => watch.see({ type: 'phase', phase: 'loading' })), 'loading');
  assert.equal(phaseAfter(40_000, () => watch.see({ type: 'text', text: 'Hi' })), 'answering');
  const prompt = { id: 'p', title: 'Run?', body: '', options: [] };
  assert.equal(phaseAfter(5_000, () => watch.see({ type: 'prompt', prompt })), 'asks');
  assert.equal(phaseAfter(60_000, () => watch.see({ type: 'prompt_closed', id: 'p' })), 'answering');
  assert.equal(phaseAfter(2_000, () => watch.see({ type: 'phase', phase: 'checking' })), 'checking');
  assert.equal(phaseAfter(1_000, () => watch.end(false)), 'finished');
  watch.see({ type: 'text', text: 'late' });
  now += 9_000;
  assert.deepEqual(watch.latest, { section: 'chat', id: 'a', phase: 'finished', workedMs: 8_000 });
});

test('both sections say the same in their own words', () => {
  const turn = { id: 'a', phase: 'finished' as const, workedMs: 72_000 };
  assert.equal(turnText({ ...turn, section: 'chat' }), 'Answered in 1 min 12 s. Your turn.');
  assert.equal(turnText({ ...turn, section: 'agents' }), 'The agents finished in 1 min 12 s and wait for you.');
});
