import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Switches } from '../src/server/agent/features.js';
import { runsHarmfulScript } from '../src/server/agent/guardrails.js';
import { askForPermission } from '../src/server/agent/permissions.js';
import { Run } from '../src/server/agent/run.js';
import { TimedPass } from '../src/server/agent/timedPass.js';
import { formatMinutes } from '../src/shared/duration.js';
import type { UserPrompt } from '../src/shared/types.js';

function setup(web: 'ask' | 'on' = 'ask') {
  const clock = { minutes: 10, now: 1_000_000 };
  const pass = new TimedPass(() => clock.minutes, () => clock.now);
  const switches: Switches = { read: () => ({ web, files: 'ask', commands: 'ask' }), change: () => undefined };
  const asked: UserPrompt[] = [];
  /** Takes the timed option whenever it is offered, and refuses otherwise. */
  const newReply = () => {
    const run: Run = new Run((event) => {
      if (event.type !== 'prompt') return;
      asked.push(event.prompt);
      const timed = event.prompt.options.some((o) => o.value === 'timed');
      setTimeout(() => run.answer(event.prompt.id, [timed ? 'timed' : 'deny']), 5);
    });
    const check = askForPermission({ run, folder: process.cwd(), switches, pass });
    return async (tool: string, input: Record<string, unknown>) =>
      (await check(tool, input, { signal: run.abort.signal } as Parameters<typeof check>[2]))?.behavior;
  };
  return { clock, asked, newReply };
}

const LIST = { command: 'ls -la "C:/Users/me/Documents"' };

test('one yes covers every feature in every chat until the time is up', async () => {
  const { clock, asked, newReply } = setup();
  const use = newReply();
  assert.equal(await use('Bash', LIST), 'allow');
  assert.match(asked[0]!.options.find((o) => o.value === 'timed')!.label, /10 minutes/);
  clock.now += 9 * 60_000;
  assert.equal(await use('Bash', { command: 'cd /d/other && git log --oneline -20' }), 'allow');
  assert.equal(await newReply()('Read', { file_path: 'D:/somewhere/else.txt' }), 'allow');
  assert.equal(await use('Glob', { path: 'C:/', pattern: '*.md' }), 'allow');
  assert.equal(await newReply()('mcp__harness__web_search', { query: 'x' }), 'allow');
  assert.equal(await use('Write', { file_path: 'brand-new-file.txt' }), 'allow');
  assert.equal(await use('Bash', { command: 'curl https://site.test' }), 'allow');
  assert.equal(asked.length, 1);
  clock.now += 2 * 60_000;
  assert.equal(await use('Bash', LIST), 'allow');
  assert.equal(asked.length, 2);
});

test('questions that arrive together need only one answer', async () => {
  const { asked, newReply } = setup();
  const use = newReply();
  const answers = await Promise.all([use('Bash', LIST), use('Read', { file_path: 'D:/a' }), use('Bash', { command: 'pwd' })]);
  assert.deepEqual(answers, ['allow', 'allow', 'allow']);
  assert.equal(asked.length, 1);
});

test('risky actions, secrets and files elsewhere still ask', async () => {
  const { asked, newReply } = setup();
  const use = newReply();
  await use('Bash', LIST);
  const risky: [string, Record<string, unknown>][] = [
    ['Bash', { command: 'rm notes.txt' }],
    ['Bash', { command: 'echo x > a.txt' }],
    ['Bash', { command: 'cat ~/.ssh/id_ed25519' }],
    ['Read', { file_path: 'D:/project/.env' }],
    ['Write', { file_path: 'D:/new.txt' }],
  ];
  for (const [tool, input] of risky) {
    assert.equal(await use(tool, input), 'deny', JSON.stringify(input));
    assert.ok(!asked.at(-1)!.options.some((o) => o.value === 'timed'));
  }
  assert.equal(asked.length, 1 + risky.length);
});

test('the web question can also give the full permission', async () => {
  const { asked, newReply } = setup();
  assert.equal(await newReply()('mcp__harness__web_search', { query: 'x' }), 'allow');
  assert.equal(await newReply()('Bash', LIST), 'allow');
  assert.equal(asked.length, 1);
});

test('names times the way people do', () => {
  assert.deepEqual([1, 10, 60, 1440].map(formatMinutes), ['1 minute', '10 minutes', '1 hour', '24 hours']);
});

test('a shorter time in Settings applies at once, and zero turns it off', async () => {
  const { clock, asked, newReply } = setup();
  const use = newReply();
  await use('Bash', LIST);
  clock.now += 3 * 60_000;
  clock.minutes = 2;
  await use('Bash', LIST);
  assert.equal(asked.length, 2);
  clock.minutes = 0;
  assert.equal(await use('Bash', LIST), 'deny');
  assert.deepEqual(asked[2]!.options.map((o) => o.value), ['allow', 'deny']);
});

test('critical actions ask every time, whatever the settings are', async () => {
  const { clock, asked, newReply } = setup('on');
  clock.minutes = 24 * 60;
  const use = newReply();
  await use('Bash', LIST);
  for (let i = 0; i < 3; i++) {
    assert.equal(await use('Bash', { command: 'rm -r build' }), 'deny');
    assert.equal(asked.length, 2 + i);
    assert.deepEqual(asked.at(-1)!.options.map((o) => o.value), ['allow', 'deny']);
  }
});

test('looks inside scripts before they run', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'script-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, 'clean up.js'), "fs.rmSync('data', { recursive: true })");
  await writeFile(path.join(dir, 'tidy.py'), 'shutil.rmtree("data")');
  await writeFile(path.join(dir, 'hello.js'), 'const format = (a) => a; console.log(format("form a:b"))');
  assert.equal(await runsHarmfulScript(dir, 'node "clean up.js"'), true);
  assert.equal(await runsHarmfulScript(dir, 'cd x && python tidy.py --all'), true);
  assert.equal(await runsHarmfulScript(dir, `node ${path.join(dir, 'tidy.py').replace(/^([A-Z]):/i, '/$1').replaceAll('\\', '/')}`), true);
  assert.equal(await runsHarmfulScript(dir, 'node hello.js && node missing.js'), false);
});
