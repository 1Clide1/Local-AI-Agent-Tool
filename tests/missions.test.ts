import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { ChatMessage } from '../src/shared/types.js';
import { isDocument } from '../src/server/agents/handover.js';
import { judge, readVerdict, runCheck, type Verdict, workOn } from '../src/server/agents/judge.js';
import { assertHarmless, isUnheard, pursue, type RoundResult } from '../src/server/agents/missions.js';
import type { Mission } from '../src/shared/agents.js';

const WORKED: RoundResult = { usedTools: true };
const TALKED: RoundResult = { usedTools: false };
const REACHED: RoundResult = { usedTools: true, report: { status: 'reached', summary: 'All tests pass' } };

/** Plays the given rounds. The last one repeats. */
async function play(rounds: RoundResult[], verdicts = [true], maxRounds = 20) {
  const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0 };
  const prompts: string[] = [];
  let checks = 0;
  const outcome = await pursue(mission, 'start', {
    round: async (prompt) => {
      prompts.push(prompt);
      return rounds[Math.min(prompts.length, rounds.length) - 1] ?? WORKED;
    },
    verify: async () => {
      const reached = verdicts[Math.min(checks++, verdicts.length - 1)] ?? true;
      return { reached, missing: reached ? '' : 'the clock shows no seconds' };
    },
    maxRounds: () => maxRounds,
    onChange: async () => undefined,
  });
  return { mission, prompts, checks, outcome };
}

test('keeps working until the goal is reached, and reminds the agent of it', async () => {
  const { mission, prompts } = await play([WORKED, WORKED, REACHED]);
  assert.deepEqual([mission.state, mission.round, mission.note], ['done', 3, 'All tests pass']);
  assert.match(prompts[1] ?? '', /Build a clock/);
});

test('does not believe the agent without proof', async () => {
  const { mission, prompts, checks } = await play([REACHED], [false, true]);
  assert.deepEqual([mission.state, checks], ['done', 2]);
  assert.match(prompts[1] ?? '', /shows no seconds/);
});

test('asks the user when the second look keeps doubting, instead of doing the work again and again', async () => {
  const { mission, checks, outcome } = await play([REACHED], [false]);
  assert.deepEqual([mission.state, checks, outcome], ['needs-you', 2, 'stuck']); // a more reliable model may try
  assert.match(mission.note ?? '', /shows no seconds/);
});

test('a new finding after a solved one is progress, so the work goes on, but not forever', async () => {
  const look = async (findings: Partial<Verdict>[]) => {
    const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0 };
    const prompts: string[] = [];
    const earlier: (string | undefined)[] = [];
    await pursue(mission, 'start', {
      round: async (prompt) => (prompts.push(prompt), REACHED),
      verify: async (_summary, before) => {
        earlier.push(before);
        return { reached: findings.length === 0, missing: '', ...findings.shift() };
      },
      maxRounds: () => 20,
      onChange: async () => undefined,
    });
    return { mission, prompts, earlier };
  };
  const solved = await look([{ missing: 'two values are wrong' }, { missing: 'only 8 of 10 are there', wasSolved: true }]);
  assert.deepEqual([solved.mission.state, solved.mission.round, solved.earlier], ['done', 3, [undefined, 'two values are wrong', 'only 8 of 10 are there']]);
  // Hiding a wrong value makes the finding go away, but not the fault.
  assert.match(solved.prompts[1] ?? '', /two values are wrong[\s\S]*cause[\s\S]*do not hide/);
  const same = await look([{ missing: 'two values are wrong' }, { missing: 'they are still wrong', wasSolved: false }]);
  assert.deepEqual([same.mission.state, same.mission.round], ['needs-you', 2]);
  const endless = await look(Array.from({ length: 9 }, (_, i) => ({ missing: `finding ${i}`, wasSolved: true })));
  assert.deepEqual([endless.mission.state, endless.mission.round], ['needs-you', 4]);
});

test('an answer in words is enough for a question, but a promise is not', async () => {
  const answered = await play([{ usedTools: false, said: 'It is 4.' }]);
  assert.deepEqual([answered.mission.state, answered.mission.round, answered.mission.note], ['done', 1, 'It is 4.']);
  const promised = await play([{ usedTools: false, said: 'I will do it now.' }, REACHED], [false, true]);
  assert.deepEqual([promised.mission.state, promised.mission.round], ['done', 2]);
});

test('reads a verdict that was cut off at the end', () => {
  assert.deepEqual(readVerdict('{"reached": false, "missing": "the seconds, and the al'), { reached: false, missing: 'the seconds, and the al' });
  assert.deepEqual(readVerdict('{"reached":true,"missing":""}'), { reached: true, missing: '' });
  assert.throws(() => readVerdict('I think so'), /no clear answer/);
});

test('the second look hears what it found before, and says whether that is solved', async (t) => {
  const asked: string[] = [];
  const engine = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString())).on('end', () => {
      asked.push(body);
      res.setHeader('content-type', 'application/json').end(JSON.stringify({ choices: [{ message: { content: '{"wasSolved":true,"parts":[],"reached":false,"missing":"only 8 of 10"}' } }] }));
    });
  });
  t.after(() => engine.close());
  await new Promise<void>((resolve) => engine.listen(0, '127.0.0.1', resolve));
  const llama = { url: `http://127.0.0.1:${(engine.address() as AddressInfo).port}`, apiKey: 'x' };
  const look = (earlier?: string) => judge(llama, 'g', 'c', 'p', 'here', AbortSignal.timeout(5_000), earlier);
  await look();
  assert.doesNotMatch(asked[0] ?? '', /wasSolved/);
  assert.deepEqual(await look('two values are wrong'), { wasSolved: true, parts: [], reached: false, missing: 'only 8 of 10' });
  assert.match(asked[1] ?? '', /two values are wrong[\s\S]*wasSolved/);
});

test('the long coding session goes on when the agent asks for the user, because nobody is there', async () => {
  const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0, isTest: true, isLongTest: true };
  const prompts: string[] = [];
  const rounds: RoundResult[] = [{ usedTools: true, report: { status: 'needs_user', summary: 'Where is src?' } }, REACHED];
  await pursue(mission, 'start', {
    round: async (prompt) => {
      prompts.push(prompt);
      return rounds[Math.min(prompts.length, rounds.length) - 1] ?? WORKED;
    },
    verify: async () => ({ reached: true, missing: '' }),
    maxRounds: () => 20,
    onChange: async () => undefined,
  });
  assert.equal(mission.state, 'done');
  assert.match(prompts[1] ?? '', /Nobody is here to answer/);
});

test('a small job of a test ends when the agent asks, because asking without need is what it looks for', async () => {
  const mission: Mission = { goal: 'Make colors.json', state: 'paused', round: 0, isTest: true };
  await pursue(mission, 'start', { round: async () => ({ usedTools: true, report: { status: 'needs_user', summary: 'Which colours?' } }), verify: async () => ({ reached: true, missing: '' }), maxRounds: () => 20, onChange: async () => undefined });
  assert.equal(mission.state, 'needs-you');
});

test('stops when only the user can help, or nothing moves on', async () => {
  const asks = await play([{ usedTools: true, report: { status: 'needs_user', summary: 'Which color?' } }]);
  assert.deepEqual([asks.mission.state, asks.mission.note], ['needs-you', 'Which color?']);
  const idle = await play([WORKED, TALKED]);
  assert.deepEqual([idle.mission.state, idle.mission.round], ['needs-you', 4]);
});

test('a round without any word or step was not heard, so it starts again', () => {
  assert.equal(isUnheard({ usedTools: false }), true);
  for (const heard of [WORKED, REACHED, { usedTools: false, said: 'It is 4.' }, { usedTools: false, error: 'out of memory' }]) assert.equal(isUnheard(heard), false);
});

test('pauses after too many rounds or errors', async () => {
  assert.deepEqual((await play([WORKED], [true], 5)).mission.round, 5);
  const broken = await play([{ usedTools: false, error: 'out of memory' }]);
  assert.deepEqual([broken.mission.state, broken.mission.round], ['paused', 3]);
  assert.match(broken.mission.note ?? '', /out of memory/);
  assert.equal((await play([{ usedTools: true, error: 'x' }, { usedTools: true, error: 'x' }, REACHED])).mission.state, 'done');
});

test('runs the check command, and refuses harmful ones', async () => {
  const env = process.env as Record<string, string>;
  const { signal } = new AbortController();
  assert.deepEqual(await runCheck('node -e "console.log(1)"', process.cwd(), env, signal), { isGood: true, output: '1' });
  assert.equal((await runCheck('node -e "process.exit(2)"', process.cwd(), env, signal)).isGood, false);
  assert.throws(() => assertHarmless('rm -rf src'));
  assert.doesNotThrow(() => assertHarmless('npm test'));
  const stop = new AbortController();
  const started = Date.now();
  setTimeout(() => stop.abort(), 300);
  await runCheck('node -e "setTimeout(()=>{},20000)"', process.cwd(), env, stop.signal);
  assert.ok(Date.now() - started < 8000);
});

test('hands over to a stronger model when it takes too long', async () => {
  const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0 };
  const outcome = await pursue(mission, 'start', { round: async () => WORKED, verify: async () => ({ reached: true, missing: '' }), maxRounds: () => 20, isTooLong: () => mission.round >= 3, onChange: async () => undefined });
  assert.deepEqual([outcome, mission.round, mission.state], ['stuck', 3, 'paused']);
});

test('stops and answers when the model goes in circles', async () => {
  const { mission, outcome } = await play([{ usedTools: true, isCircling: true, error: 'the same step again' }]);
  assert.deepEqual([outcome, mission.state, mission.round], ['stuck', 'needs-you', 2]);
  assert.match(mission.note ?? '', /in circles/);
});

test('a model whose tests failed again and again gives the work away at once', async () => {
  const { mission, outcome } = await play([{ usedTools: true, isLost: true }]);
  assert.deepEqual([outcome, mission.state, mission.round], ['stuck', 'needs-you', 1]);
  assert.match(mission.note ?? '', /tests failed again and again/);
});

test('a round that only repeats earlier steps counts as going in circles', async () => {
  const { mission, outcome } = await play([WORKED, { usedTools: true, isRepeat: true }]);
  assert.deepEqual([outcome, mission.state, mission.round], ['stuck', 'needs-you', 3]);
  // Repeating a step once, such as a last test before the report, is fine.
  assert.equal((await play([WORKED, { usedTools: true, isRepeat: true }, WORKED, REACHED])).mission.state, 'done');
});

test('the same problem again and again goes to another model, also when only the numbers differ', async () => {
  const mission: Mission = { goal: 'Build a clock', check: 'npm test', state: 'paused', round: 0 };
  let count = 0;
  const outcome = await pursue(mission, 'start', { round: async () => REACHED, verify: async () => ({ reached: false, missing: `the command "npm test" failed:\nError: port ${3000 + count++} is taken` }), maxRounds: () => 20, onChange: async () => undefined });
  assert.deepEqual([outcome, mission.state, mission.round], ['stuck', 'needs-you', 4]);
  assert.match(mission.note ?? '', /same thing is still not right/);
  // Different problems one after another are progress.
  const other: Mission = { goal: 'Build a clock', check: 'npm test', state: 'paused', round: 0 };
  const problems = ['no hands', 'no seconds', 'no numbers', 'no color', 'no sound', 'no name'];
  await pursue(other, 'start', { round: async () => REACHED, verify: async () => ({ reached: problems.length === 0, missing: problems.shift() ?? '' }), maxRounds: () => 20, onChange: async () => undefined });
  assert.equal(other.state, 'done');
});

test('stops and asks when the user keeps saying no, and no other model tries it instead', async () => {
  const { mission, outcome } = await play([{ usedTools: true, isRefused: true }]);
  assert.deepEqual([outcome, mission.state, mission.round], ['ended', 'needs-you', 1]);
  assert.match(mission.note ?? '', /do not want/);
});

test('the second look sees everything since the goal was given, also from before a crash', () => {
  const say = (role: 'user' | 'assistant', text: string): ChatMessage => ({ role, parts: [{ type: 'text', text }] });
  const talk = [say('user', 'Old goal'), say('assistant', 'done'), say('user', 'Build it'), say('assistant', 'a.js'), say('user', 'The app was closed.'), say('assistant', 'b.js')];
  assert.deepEqual(workOn('Build it', talk), talk.slice(2));
  assert.deepEqual(workOn('Never said', talk), talk);
  assert.deepEqual(['README.md', 'docs/screenshot.jpg', 'src/a.ts', 'package.json'].map(isDocument), [true, true, false, false]);
});

test('tests that pass but never end are noticed, instead of waiting ten minutes for them', async () => {
  const env = process.env as Record<string, string>;
  const { signal } = new AbortController();
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'hang-')), 'hang.mjs');
  await writeFile(file, "console.log('ok 1 - adds'); setTimeout(() => {}, 60000);");
  const startedAt = Date.now();
  const checked = await runCheck(`node "${file}"`, path.dirname(file), env, signal, 700);
  assert.deepEqual([checked.isGood, checked.isHanging], [false, true]);
  assert.ok(Date.now() - startedAt < 15_000);
  // A quiet start is no reason to stop.
  assert.equal((await runCheck('node -e "setTimeout(()=>console.log(1),1200)"', path.dirname(file), env, signal, 300)).isGood, true);
  await rm(path.dirname(file), { recursive: true, force: true });
});
