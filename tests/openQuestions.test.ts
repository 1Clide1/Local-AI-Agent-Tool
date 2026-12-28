import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Run } from '../src/server/agent/run.js';

const YES_NO = [{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 1));

test('"yes" and "no" in text or by voice answer an ordinary question', async () => {
  const run = new Run(() => undefined);
  for (const [text, answer] of [['Yes, do it', 'allow'], ['no', 'deny'], ['allow once', 'allow']] as const) {
    const asked = run.ask('Run a command?', '', YES_NO);
    assert.equal(run.hear(text), 'answered', text);
    assert.equal(await asked, answer, text);
  }
  assert.equal(run.hear('yes'), undefined); // nothing is open
});

test('deleting and replacing need a click, and a remark is no answer', async () => {
  const run = new Run(() => undefined);
  const asked = run.ask('Delete?', '', YES_NO, 'This deletes files.');
  assert.equal(run.hear('yes'), 'needs-click');
  assert.equal(run.hear('make the title blue'), undefined);
  assert.equal(run.hear('no'), 'answered');
  assert.equal(await asked, 'deny');
});

test('the user says when something in the browser is done, and "not yet" is not done', async () => {
  const run = new Run(() => undefined);
  const asked = run.ask('Your turn: sign in', '', []);
  for (const text of ['not yet', 'wait', 'one moment please', "I'm not done"]) assert.equal(run.hear(text), 'waiting', text);
  assert.equal(run.hear('done'), 'answered');
  assert.equal(await asked, 'done');
  const skipped = run.ask('Your turn: sign in', '', []);
  assert.equal(run.hear('skip'), 'answered');
  assert.equal(await skipped, 'skip');
  // More than "done" is an answer, and also something for the agent.
  const more = run.ask('Your turn: sign in', '', []);
  assert.equal(run.hear('I am in, now open the prices'), 'answered-and-more');
  assert.equal(await more, 'done');
});

test('two open questions are answered one after the other, and none gets lost', async () => {
  const run = new Run(() => undefined);
  const [first, second] = [run.helper('A', () => undefined), run.helper('B', () => undefined)];
  const answers: string[] = [];
  void first.ask('Your turn: sign in to a', '', []).then(() => answers.push('a'));
  void second.ask('Your turn: sign in to b', '', []).then(() => answers.push('b'));
  run.hear('done');
  await settle();
  assert.deepEqual(answers, ['a']);
  run.hear('done');
  await settle();
  assert.deepEqual(answers, ['a', 'b']);
});

test('a question of the agent takes any words', async () => {
  const run = new Run(() => undefined);
  const asked = run.askFreely('Which colour?', '', [{ value: '0', label: 'Blue' }, { value: '1', label: 'Red' }], 1_000);
  assert.equal(run.hear('green, like the sea'), 'answered');
  assert.deepEqual(await asked, { text: 'green, like the sea' });
  assert.deepEqual(await run.askFreely('Which colour?', '', [{ value: '0', label: 'Blue' }], 5), {}); // nobody answered
});

test('an open question can be looked up to explain it, and stays open', async () => {
  const run = new Run(() => undefined);
  const answer = run.ask('Run a command?', 'command: pip install yt-dlp', [{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }], 'This installs programs.');
  const open = run.openPrompt();
  assert.equal(open?.body, 'command: pip install yt-dlp');
  assert.equal(run.openPrompt(open.id)?.title, 'Run a command?');
  // Asking back is no answer.
  assert.equal(run.hear('what does this command do?'), undefined);
  assert.ok(run.openPrompt());
  run.answer(open.id, ['deny']);
  assert.equal(await answer, 'deny');
  assert.equal(run.openPrompt(), undefined);
});
