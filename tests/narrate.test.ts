import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Helper } from '../src/shared/agents.js';
import { changeOf, largest, mergeCharts, money, risers, type MarketRow } from '../src/shared/market.js';
import { Narrator } from '../src/shared/narrate.js';

const call = (name: string, input: unknown) => ({ type: 'tool' as const, call: { id: '1', name: `mcp__harness__${name}`, input } });
const helper = (state: Helper['state'], result?: string) => ({ type: 'helper' as const, helper: { id: 'a', title: 'Watch New Pairs', kind: 'research' as const, state, steps: 1, ...(result ? { result } : {}) } });

test('explains what the team does, and nothing twice', () => {
  const narrator = new Narrator();
  assert.equal(narrator.next(call('browser', { action: 'open', url: 'https://example.com/pulse?x=1' })), 'The main agent opens example.com.');
  assert.equal(narrator.next(call('browser', { action: 'click', ref: 'e1' })), undefined);
  assert.equal(narrator.next(call('delegate', { tasks: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] })), 'The main agent hands out 3 tasks: A, B and C.');
  assert.equal(narrator.next(helper('working')), undefined);
  const step = (name: string, input: unknown) => narrator.next({ type: 'tool', call: { id: '2', name, input } });
  assert.equal(step('Write', { file_path: 'C:\\x\\src\\App.tsx' }), 'The main agent writes App.tsx.');
  assert.equal(step('Write', { file_path: 'C:\\x\\src\\App.tsx' }), undefined);
  assert.equal(step('Bash', { command: 'npm test', description: 'Run the tests' }), 'The main agent runs a command: Run the tests.');
  assert.equal(narrator.next({ type: 'answer', text: 'I work in the folder shop.' }), 'I work in the folder shop.');
  assert.equal(narrator.next(helper('done', '**Report:**\n\nMOONCAT rose the most, by 105%. The others moved less.')), '"Watch New Pairs" is finished. MOONCAT rose the most, by 105%.');
  assert.equal(narrator.next(helper('done', 'again')), undefined);
  assert.equal(narrator.next({ type: 'prompt', prompt: { id: 'p', title: 'Do you want to sign in to example.com?', body: '', options: [] } }), 'Your turn: Do you want to sign in to example.com? Tell me when you are done.');
  const options = [{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }];
  assert.equal(narrator.next({ type: 'prompt', prompt: { id: 'q', title: 'Run a command?', body: '', options } }), 'I need your permission: Run a command?');
  // The warning comes first, with what could happen.
  assert.match(narrator.next({ type: 'prompt', prompt: { id: 'r', title: 'Replace a file?', body: '', options, warning: 'What is in a.txt now will be deleted.' } }) ?? '', /^Careful\. Something could be deleted\..*lost for good.*I need your permission: Replace a file\?/);
  assert.equal(narrator.next({ type: 'text', text: 'x' }), undefined);
});

test('puts the lists of several sub-agents into one picture', () => {
  const row = (name: string, from: number, to: number, section = 'New'): MarketRow => ({ name, section, points: [[0, from], [60, to]] });
  const chart = mergeCharts({ source: 's', label: 'MC', rows: [row('A', 100, 150), row('B', 100, 90)] }, { source: 's', label: 'MC', rows: [row('B', 100, 300), row('C', 9000, 9000, 'Old')] });
  assert.deepEqual(chart.rows.map(({ name }) => name), ['A', 'B', 'C']);
  assert.deepEqual([risers(chart.rows, 5).map(({ name }) => name), largest(chart.rows, 1)[0]?.name], [['B', 'A'], 'C']);
  assert.equal(changeOf(row('A', 0, 5)), 0);
  assert.deepEqual([money(12_430), money(1_250_000), money(410), money(0.0042)], ['$12.4K', '$1.3M', '$410', '$0.0042']);
});
