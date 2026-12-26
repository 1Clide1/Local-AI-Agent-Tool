import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Run } from '../src/server/agent/run.js';
import { TeamLead, type Team } from '../src/server/agents/helpers.js';
import { LEAD } from '../src/server/agents/teamBoard.js';
import type { Helper } from '../src/shared/agents.js';

/** A team whose members work until the test lets them finish. */
function setUp(limit = 3) {
  const run = new Run(() => undefined);
  const ram = { isEnough: true };
  const finish = new Map<string, (report: string) => void>();
  const started: string[] = [];
  const lead = new TeamLead({ chatId: 'c', folder: 'work', run, limit } as Team, async (_team, _board, helper: Helper, _task, _show, onRun) => {
    const own = run.helper(helper.title, () => undefined);
    onRun(own);
    started.push(helper.title);
    return new Promise<string>((resolve, reject) => {
      finish.set(helper.title, resolve);
      own.abort.signal.addEventListener('abort', () => reject(new Error('Stopped')));
    });
  }, undefined, () => ram.isEnough, 1);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  return { lead, finish, started, settle, ram };
}
const task = (title: string, more = {}) => ({ title, kind: 'code' as const, task: `Do ${title}`, ...more });

test('hands out work, goes on, and gets every report once', async () => {
  const { lead, finish, started, settle } = setUp();
  lead.hand([task('A'), task('B')]);
  await settle();
  assert.deepEqual([started, lead.busy.length], [['A', 'B'], 2]);
  assert.match(lead.overview(), /"A": working\n- "B": working/);
  finish.get('A')?.('A is ready');
  finish.get('B')?.('B is ready');
  assert.equal(await lead.wait(['a']), '## A (done)\nA is ready');
  assert.equal(await lead.wait(), '## B (done)\nB is ready');
  assert.equal(await lead.wait(), '');
});

test('a part waits for the one that it needs, also from an earlier round', async () => {
  const { lead, finish, started, settle } = setUp();
  lead.hand([task('Code'), task('Tests', { after: ['code'] })]);
  await settle();
  assert.deepEqual(started, ['Code']);
  finish.get('Code')?.('done');
  await settle();
  assert.deepEqual(started, ['Code', 'Tests']);
  lead.hand([task('Docs', { after: ['Tests', 'nobody'] })]);
  await settle();
  assert.equal(started.includes('Docs'), false);
  finish.get('Tests')?.('done');
  await settle();
  assert.equal(started.includes('Docs'), true);
  await lead.stopAll();
});

test('corrects and stops one of them, and the others go on', async () => {
  const { lead, finish, settle } = setUp();
  lead.hand([task('A', { files: ['a.js'] }), task('B')]);
  await settle();
  const [a] = lead.busy;
  assert.match(lead.tell('a', 'Use TypeScript'), /reads this after its next action/);
  assert.match(lead.board.newsFor(a?.id ?? '') ?? '', /main agent says, and this counts more than your task: Use TypeScript/);
  assert.match(lead.tell('Z', 'x'), /no sub-agent called "Z"/);
  // The leader does not write into a file that somebody works on either.
  assert.ok(lead.board.conflict(LEAD, 'Write', { file_path: 'a.js' }));
  assert.match(lead.stop('A'), /was stopped/);
  await settle();
  assert.deepEqual(lead.busy.map(({ title }) => title), ['B']);
  assert.equal(lead.board.conflict(LEAD, 'Write', { file_path: 'a.js' }), undefined);
  assert.match(lead.tell('A', 'x'), /has finished already/);
  finish.get('B')?.('fine');
  assert.match(await lead.wait(), /A \(failed\)\nStopped\.[\s\S]*B \(done\)/);
});

test('somebody who has not started yet can be stopped, and the end stops everybody', async () => {
  const { lead, started, settle } = setUp(1);
  lead.hand([task('A'), task('B'), task('C')]);
  await settle();
  assert.deepEqual(started, ['A']);
  lead.stop('B');
  await lead.stopAll();
  assert.deepEqual([started, lead.busy.length], [['A'], 0]);
});

test('with little RAM left, sub-agents work one after another, but never nobody', async () => {
  const { lead, finish, started, settle, ram } = setUp();
  ram.isEnough = false;
  lead.hand([task('A'), task('B'), task('C')]);
  await settle();
  assert.deepEqual(started, ['A']);
  finish.get('A')?.('done');
  await settle();
  await settle();
  assert.deepEqual(started, ['A', 'B']);
  // Another program was closed.
  ram.isEnough = true;
  await settle();
  await settle();
  assert.deepEqual(started, ['A', 'B', 'C']);
});
